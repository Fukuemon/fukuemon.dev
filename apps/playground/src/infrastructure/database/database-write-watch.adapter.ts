import type { Store } from "@fukuemon/sql-runtime";
import { type WorkerSqlDatabase, lastTransactionStatus } from "@fukuemon/sql-runtime/worker";

import {
  type WriteMark,
  WRITE_PROBE_SQL,
  checkWrite,
  parseCommittedRow,
  parseWriteMarkRow,
} from "../../domain/database/write-probe.logic";
import type { DatabaseWrittenMark } from "../persistence/database-written-mark";
import { createStore } from "../../shared/store/store";

/** 書き換えと未確定のトランザクションを追う DB。run と exchange の結果は、元の DB と同じである。 */
export type WatchedDatabase = WorkerSqlDatabase & {
  /**
   * DB を変える SQL を実行したか。取り消されずに確定したときに true に、clear が成功すると false になる。
   * 状態を読めないときと、通信に失敗したときは、変えた扱いにする。SQL のエラーの応答は、トランザクション ID の進みで判定する。
   * 保存する DB では、判定の前に DB が停止したか、別のタブに切り替わったか、clear が失敗したときも、変えた扱いにする。保存しない DB は、停止しても clear が失敗しても、変えた扱いを足さない。判定は、実行の応答より後に終わる。
   * 保存する DB では、前に開いたときに変えた扱いも含む。
   */
  databaseWritten: Store<boolean>;
  /** SQL のペインか Node のコードの接続が、トランザクションを開いたままにしているか。 */
  inTransaction: Store<boolean>;
  /** 送った要求のうち、書き換えたかの判定が済んでいないものがあるか。 */
  unjudged: () => boolean;
  /** 判定が済むか、変えた扱いか、トランザクションが開いていると分かるまで待つ。timeoutMs を超えたら待つのをやめる。 */
  judge: (timeoutMs: number) => Promise<void>;
  /** 応答を受けた要求の判定が終わるまで待つ。 */
  checked: () => Promise<void>;
};

/** run で開いたトランザクションの持ち主。 */
const SQL_PANE = Symbol("sql-pane");

/** 応答が無くて判定が進まないときに、次に判定を試すまでの間（ms）。 */
const JUDGE_RETRY_MS = 50;

/**
 * SQL のペインの run と、Node のコードの exchange の両方を見て、DB の書き換えと未確定のトランザクションを追う。
 * DB が開いたトランザクションの外にあるときに、次に振るトランザクション ID を読み、前に読んだ ID からの範囲で書き換えを判定する。
 *
 * @param database - ページの PGlite
 * @param mark - 保存する DB の、書き換えた印。保存しない DB では渡さない
 * @returns 同じ操作に databaseWritten と inTransaction を足した DB。SQL の実行環境のつなぎには、こちらを登録する
 */
export function watchDatabaseWrites(
  database: WorkerSqlDatabase,
  mark?: DatabaseWrittenMark,
): WatchedDatabase {
  let written = false;
  const databaseWritten = createStore(mark?.prior.getSnapshot() ?? false);
  const refresh = () => databaseWritten.set(written || (mark?.prior.getSnapshot() ?? false));
  mark?.prior.subscribe(refresh);
  // constraint: ロックを取る前は、ほかのタブが DB を書き換えうる。取った直後、この DB を作る前に印を読み直す
  if (mark) database.onClaim(mark.reread);
  const markWritten = () => {
    written = true;
    mark?.written();
    refresh();
  };
  const inTransaction = createStore(false);
  const connections = new Map<string, symbol>();
  let owner: symbol | undefined;
  let baseline: Promise<WriteMark | undefined> | undefined;
  let clears = 0;
  // constraint: 閉じた接続の要求は応答が来ないことがあるので、応答の件数でなく、判定が済んだ位置で未判定を持つ
  let sent = 0;
  let judged = 0;
  let runs = 0;
  let checks: Promise<void> = Promise.resolve();

  const setOwner = (next: symbol | undefined) => {
    owner = next;
    inTransaction.set(next !== undefined);
  };
  const probeRow = (sql: string) => database.probe(sql).catch(() => undefined);
  const probe = () => probeRow(WRITE_PROBE_SQL).then(parseWriteMarkRow);
  // constraint: 判定はトランザクションが閉じるまで Worker で待つので、開いている間は送らない
  const canProbe = (at: number) => at === clears && owner === undefined && runs === 0;

  const noteUnchanged = () => {
    if (!written && sent === judged && owner === undefined) mark?.unchanged();
  };

  const check = async (at: number) => {
    if (!baseline || written || !canProbe(at)) return;
    const start = await baseline;
    if (!canProbe(at)) return;
    const upto = sent;
    const after = await probe();
    if (at !== clears) return;
    // constraint: 印を待つ間にほかの接続がトランザクションを開くと読めないので、閉じた後の確認に任せる
    if (!after && owner !== undefined) return;
    const result = checkWrite(start, after, false);
    let changed = result.kind === "written";
    if (result.kind === "scan") {
      if (!canProbe(at)) return;
      changed = parseCommittedRow(await probeRow(result.sql));
      if (at !== clears) return;
    }
    judged = upto;
    if (changed) {
      markWritten();
      return;
    }
    baseline = Promise.resolve(after);
    noteUnchanged();
  };
  const scheduleCheck = () => {
    const at = clears;
    checks = checks
      .then(() => check(at))
      .catch((error: unknown) => {
        console.error("DB の書き換えを確認できない", error);
        markWritten();
      });
  };
  // constraint: 最初の要求より前に送る。要求は送った順に DB で実行される
  const prepare = () => {
    baseline ??= probe();
  };

  const unjudged = () => sent > judged;
  const judge = async (timeoutMs: number) => {
    const deadline = Date.now() + timeoutMs;
    const waiting = () => unjudged() && !written && owner === undefined && Date.now() < deadline;
    const retry = async () => {
      while (waiting()) {
        // constraint: check は判定を進めずに終わることがあるので、checks を待つだけにせず、判定を足してから確かめる
        scheduleCheck();
        await checks;
        if (waiting()) await new Promise((resolve) => setTimeout(resolve, JUDGE_RETRY_MS));
      }
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    // constraint: 長い SQL の実行中の判定は Worker で待たされるので、checks の外で打ち切る
    const timeout = new Promise<void>((resolve) => (timer = setTimeout(resolve, timeoutMs)));
    await Promise.race([retry(), timeout]);
    clearTimeout(timer);
  };

  database.status.subscribe(() => {
    const { kind } = database.status.getSnapshot();
    if (kind !== "stopped" && kind !== "switched") return;
    // constraint: 停止した DB と別のタブに渡した DB のトランザクションは残らない。作り直した DB の ID は、前の印と比べられない
    // constraint: 保存しない DB は停止すると初期の状態に戻るので、判定の前の書き換えを残すのは保存する DB だけにする
    setOwner(undefined);
    connections.clear();
    baseline = undefined;
    if (mark && sent > judged) markWritten();
    judged = sent;
    clears += 1;
  });
  // constraint: 読み込みに失敗したときに読んだ印を残すと、次の判定が、読むだけの実行を書き換えにする
  database.phase.subscribe(() => {
    const { kind } = database.phase.getSnapshot();
    if (kind === "failed") baseline = undefined;
    if (kind === "ready") noteUnchanged();
  });

  return {
    ...database,
    databaseWritten,
    inTransaction,
    unjudged,
    judge,
    checked: () => checks,
    run: async (sql) => {
      // constraint: ロックを取れない要求は DB に届かないので、判定と印に含めない
      if (!database.claimed()) {
        const refused = await database.claim();
        if (refused) return { error: refused, ms: 0 };
      }
      prepare();
      const at = clears;
      mark?.beforeRequest();
      sent += 1;
      runs += 1;
      try {
        const response = await database.run(sql);
        if (at === clears) {
          if (response.inTransaction === true) setOwner(SQL_PANE);
          // constraint: ほかの接続を待ちきれなかった応答は inTransaction を持たないので、その接続の状態を消さない
          else if (owner === SQL_PANE) setOwner(undefined);
        }
        return response;
      } catch (error) {
        if (at === clears) {
          if (owner === SQL_PANE) setOwner(undefined);
          markWritten();
        }
        throw error;
      } finally {
        runs -= 1;
        scheduleCheck();
      }
    },
    exchange: async (connection, message) => {
      const token = connections.get(connection) ?? Symbol(connection);
      connections.set(connection, token);
      if (!database.claimed()) {
        const refused = await database.claim();
        if (refused) return { error: refused };
        // constraint: ロックを待つ間に閉じた接続の要求は送らない。送ると、閉じる処理の後に DB に届く
        if (connections.get(connection) !== token)
          return { error: { message: "接続が閉じました" } };
      }
      prepare();
      const at = clears;
      mark?.beforeRequest();
      sent += 1;
      const response = await database.exchange(connection, message);
      // constraint: 閉じた接続と消した DB の応答は、今の状態に含めない
      if (at !== clears || connections.get(connection) !== token) return response;
      if ("error" in response) {
        if (owner === token) setOwner(undefined);
        markWritten();
        return response;
      }
      const status = lastTransactionStatus(response.message);
      if (status === "I") {
        if (owner === token) setOwner(undefined);
        scheduleCheck();
      } else if (status !== undefined) setOwner(token);
      return response;
    },
    close: (connection) => {
      const token = connections.get(connection);
      connections.delete(connection);
      database.close(connection);
      if (token !== undefined && owner === token) setOwner(undefined);
      // constraint: 閉じる前の要求が確定した書き換えは、応答を含めないので、ここで確認する
      scheduleCheck();
    },
    clear: async () => {
      const upto = sent;
      const lost = unjudged();
      clears += 1;
      connections.clear();
      baseline = undefined;
      setOwner(undefined);
      try {
        await database.clear();
      } catch (error) {
        if (mark) {
          if (lost) markWritten();
        } else {
          // constraint: 保存しない DB は、停止と同じく、捨てた要求の書き換えを判定しない。消す間に届いた要求は残す
          judged = Math.max(judged, upto);
        }
        throw error;
      }
      judged = upto;
      written = false;
      mark?.reset();
      refresh();
    },
  };
}
