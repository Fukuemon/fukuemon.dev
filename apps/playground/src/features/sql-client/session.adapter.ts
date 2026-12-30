import {
  type DatabaseStatus,
  type SchemaResponse,
  type SqlResponse,
  type Store,
  readSchema,
} from "@fukuemon/sql-runtime";
import {
  type LoadPhase,
  type WorkerSqlDatabase,
  createBrowserDatabase,
} from "@fukuemon/sql-runtime/worker";
import type { DatabaseWrittenMark } from "../../infrastructure/persistence/database-written-mark";
import { type RuntimeBridge, createRuntimeBridge } from "@fukuemon/runtime-bridge";

import type { LoadFailed, ProjectLoad } from "../../infrastructure/project/project";
import {
  type Workspace,
  type WorkspaceLoad,
  createSaver,
  createWorkspace,
} from "../../infrastructure/persistence/workspace";
import { coalesce } from "../../shared/lib/coalesce.logic";
import type { ManualSaveResult } from "../../shared/lib/manual-save";
import { type PendingReset, createPendingReset } from "../../shared/store/pending-reset";
import { createStore } from "../../shared/store/store";
import { type SqlRecord, isSqlRecord } from "./sql-record.logic";
import {
  type WriteMark,
  WRITE_PROBE_SQL,
  checkWrite,
  parseCommitted,
  parseWriteMark,
} from "../../domain/database/write-probe.logic";

/**
 * SQL だけを動かすツールの、React の外の状態と操作。入力欄の SQL、実行中かどうか、DB を持つ。
 * 実行する処理は execute の 1 つにし、画面の実行のボタンのほかの呼び出し元も、これを呼ぶ。
 */
export type SqlSession = {
  status: Store<DatabaseStatus>;
  phase: Store<LoadPhase>;
  /** プロジェクトの、最初に開くファイルの名前。 */
  fileName: string;
  query: Store<string>;
  running: Store<boolean>;
  /** このページで SQL を 1 回でも DB に送ったか。初期の状態に戻しても false に戻らない。 */
  executed: Store<boolean>;
  setQuery: (sql: string) => void;
  /** 初期の状態に戻した回数。入力欄は、増えたときに元に戻す履歴を消す。 */
  resets: Store<number>;
  /** PGlite の読み込みを始める。 */
  load: () => Promise<void>;
  /** SQL を実行し、結果を返す。実行中に呼んだときは、実行せずに error を返す。確定待ちの確定をやめて実行しなかったときは undefined を返す。 */
  execute: (sql: string) => Promise<SqlResponse | undefined>;
  /** IndexedDB を読めず、入力欄の SQL を保存できないときは false である。 */
  canSave: boolean;
  /** 最後の保存が失敗したときは true である。 */
  saveFailed: Store<boolean>;
  /** このページで最後に保存が通った時刻。まだ保存していないときと、初期の状態に戻した後は undefined である。 */
  savedAt: Store<number | undefined>;
  /**
   * 保存を待っているか失敗した SQL を保存し、終わるまで待つ。SQL は実行しない。
   * 初期の状態に戻している間は終わるのを待ち、戻せたときは何も書かない。
   * 保存の途中に重ねて呼んだときは、今の保存の後にもう 1 回だけ保存し、呼んだ全部が最後の保存の結末を受け取る。
   */
  save: () => Promise<ManualSaveResult>;
  /** IndexedDB に保存した SQL があるか。保存が通ると true に、消すと false になる。 */
  hasSaved: Store<boolean>;
  /**
   * DB を変えたかもしれないか。SQL を実行すると true に、初期の状態に戻すと false になる。
   * 実行した SQL が DB を変えたかは見分けず、SELECT だけを実行したときも true にする。
   */
  databaseChanged: Store<boolean>;
  /**
   * 訪問者が変えた入力欄の SQL を、まだ保存できていないか。入力欄を変えると true に、その SQL の保存が通ると false になる。
   * IndexedDB を読めないときは、入力欄を変えた後は初期の状態に戻すまで true のままにする。
   */
  queryUnsaved: Store<boolean>;
  /**
   * DB を変える SQL を実行したか。書き込みでトランザクション ID が振られ、取り消されずに確定したときに true に、初期の状態に戻す操作で DB を消せると false になる。
   * SELECT だけの実行や、ROLLBACK とエラーで取り消された書き込みでは変えない。振られたかや状態を読めないときは、変えた扱いにする。
   */
  databaseWritten: Store<boolean>;
  /**
   * トランザクションを開いたままにしているか。開いている間は true に、COMMIT、ROLLBACK、エラー時の自動ロールバック、初期の状態に戻す操作で DB を消せたときに false になる。
   */
  inTransaction: Store<boolean>;
  /** DB を消してから、途中の保存が終わるのを待って保存した SQL を消し、入力欄を初期の SQL に戻す。DB は、次に使うときに初期データで作り直す。DB を消せないときは失敗し、保存した SQL と入力欄を変えない。DB を消せた後に保存した SQL を消せないときも失敗し、トランザクションと DB の書き換えの扱いは戻して、入力欄と保存の状態は変えない。消している間の setQuery は無視し、reset を重ねて呼んだときは、同じ Promise を返す。 */
  reset: () => Promise<void>;
  /** 確認を出さない「初期の状態に戻す」の確定待ち。sqlQuery は、確定待ちの間だけ入力欄に出す SQL である。確定は DB を消さず、保存した SQL を消して入力欄を確定する。execute、setQuery、save は、確定待ちの間は確定してから働く。 */
  pendingReset: PendingReset & { sqlQuery: Store<string | undefined> };
  /** 最後の実行の結果。id は実行ごとに増える。画面の配置が替わって結果の表を作り直しても、同じ結果を出すために持つ。 */
  shown: Store<{ id: number; response: SqlResponse } | undefined>;
  /** SQL を実行し終えるか、初期の状態に戻し終えるたびに増える数。テーブルの一覧は、増えたときに DB から読み直す。 */
  databaseVersion: Store<number>;
  /** DB のスキーマを読む。実行中かどうかと、DB を変えたかもしれないかの印を変えない。 */
  readSchema: () => Promise<SchemaResponse>;
};

/** SqlSession の保存の依存。saved は開いたときに読んだ内容、storage は書き込み先、now は時刻の取得である。 */
export type SqlPersistence = {
  saved: WorkspaceLoad<unknown>;
  storage: Workspace<SqlRecord>;
  now?: () => number;
  /** DB を IndexedDB に残すときは true にする。前に開いたときに DB を変えたかを知れないので、開いたときから変えた扱いにする。 */
  keepsDatabase?: boolean;
  /** Node の実行環境と同じ DB を使うときの、DB を書き換えた印。 */
  writtenMark?: DatabaseWrittenMark;
};

const noStorage: Workspace<SqlRecord> = {
  load: async () => ({ kind: "empty" }),
  save: async () => undefined,
  clear: async () => undefined,
};

type SqlProject = Extract<ProjectLoad<"sql">, { kind: "opened" }>["project"];

/**
 * SQL のページの状態を作る。DB を作って中継に `sql` の名前で登録し、保存してあるレコードが `isSqlRecord` に通れば入力欄の SQL とバージョンを引き継ぐ。
 * 保存を渡さないときは何も残さない。saved が unavailable でも `storage.save` は呼び、canSave を false にする。書き込みを止めるのは、渡した保存先である。
 */
export function createSqlSession(
  project: SqlProject,
  createDatabase: (initialSql?: string) => WorkerSqlDatabase = (initialSql) =>
    createBrowserDatabase(initialSql === undefined ? {} : { initialSql }),
  { saved, storage, now = Date.now, keepsDatabase = false, writtenMark }: SqlPersistence = {
    saved: { kind: "empty" },
    storage: noStorage,
  },
  bridge: Pick<RuntimeBridge, "register"> = createRuntimeBridge(),
): SqlSession {
  const database = createDatabase(project.initialSql);
  bridge.register("sql", database);
  const record = saved.kind === "saved" && isSqlRecord(saved.record) ? saved.record : undefined;
  // 保存してあったバージョンを引き継ぐ。初期ファイルのバージョンと違ったことを、保存しても消さない
  let version = record?.version ?? project.version;
  const initialQuery = project.files[project.open] ?? "";
  const query = createStore(record?.sql ?? initialQuery);
  const canSave = saved.kind !== "unavailable";
  const hasSaved = createStore(record !== undefined);
  // 保存が通ったときだけ、保存した SQL がある扱いにする
  const queryUnsaved = createStore(false);
  const savedAt = createStore<number | undefined>(undefined);
  // constraint: 列に最後に並べたレコードだけを持つ。それより前の待ちのレコードは、列が捨てる
  let unfinished: SqlRecord | undefined;
  const saver = createSaver({
    ...storage,
    save: (next: SqlRecord) =>
      storage
        .save(next)
        .then(() => {
          hasSaved.set(canSave);
          if (canSave) savedAt.set(next.savedAt);
          // constraint: 後の変更が保存を待っているときは、保存していない扱いのままにする
          if (canSave && next.sql === query.getSnapshot()) queryUnsaved.set(false);
        })
        .finally(() => {
          if (unfinished === next) unfinished = undefined;
        }),
  });
  const enqueue = (sql: string) => {
    unfinished = { sql, version, savedAt: now() };
    saver.save(unfinished);
  };
  // constraint: written はこのページの書き換えだけを持つ。前に開いたときの印は、結果が出る前は true なので判定に使わない
  let written = false;
  const databaseWritten = createStore(writtenMark?.prior.getSnapshot() ?? false);
  const publishWritten = () =>
    databaseWritten.set(written || (writtenMark?.prior.getSnapshot() ?? false));
  writtenMark?.prior.subscribe(publishWritten);
  const inTransaction = createStore(false);
  let txStartMark: WriteMark | undefined;
  const running = createStore(false);
  const executed = createStore(false);
  const runOrUndefined = (sql: string) => database.run(sql).catch(() => undefined);
  const readWriteMark = async () => parseWriteMark(await runOrUndefined(WRITE_PROBE_SQL));
  const markWritten = () => {
    written = true;
    publishWritten();
    writtenMark?.written();
  };
  // constraint: 保存しない DB は停止すると初期の状態に戻るので、判定の前の書き換えを残すのは保存する DB だけにする
  const unjudged = () =>
    writtenMark !== undefined && (running.getSnapshot() || inTransaction.getSnapshot());
  const forgetTransaction = () => {
    txStartMark = undefined;
    inTransaction.set(false);
  };
  let stops = 0;
  // constraint: 停止した DB のトランザクションは残らないので、戻った後に開いたままと扱わない
  database.status.subscribe(() => {
    if (database.status.getSnapshot().kind !== "stopped") return;
    stops += 1;
    if (unjudged()) markWritten();
    forgetTransaction();
  });
  const clearDatabase = () => {
    // constraint: clear は待っている実行を解決するので、呼ぶ前に未判定かを読む
    const lost = unjudged();
    return database.clear().catch((error: unknown) => {
      if (lost) markWritten();
      forgetTransaction();
      throw error;
    });
  };
  database.phase.subscribe(() => {
    const { kind } = database.phase.getSnapshot();
    // constraint: 実行せずに閉じた新しい DB が、次に開いたときに書き換えた扱いにならないようにする
    if (kind === "ready" && !running.getSnapshot() && !written) writtenMark?.unchanged();
  });
  const databaseChanged = createStore(keepsDatabase);
  const resets = createStore(0);
  const databaseVersion = createStore(0);
  const shown = createStore<{ id: number; response: SqlResponse } | undefined>(undefined);
  const bumpVersion = () => databaseVersion.set(databaseVersion.getSnapshot() + 1);
  // 消している間は、setQuery の保存を捨て、reset を重ねて呼んでも消す操作を 1 つにする
  let resetting: Promise<void> | undefined;
  const saveQuery = async (): Promise<ManualSaveResult> => {
    if (!canSave) return "unavailable";
    if (resetting) {
      const reset = await resetting.then(
        () => true,
        () => false,
      );
      if (reset) return "saved";
    }
    const write = () => enqueue(query.getSnapshot());
    // constraint: failed は前の書き込みの結末なので、今の SQL が書き込み中か待ちのときは、並べ直さずにその結末を待つ
    if (saver.failed.getSnapshot() && unfinished?.sql !== query.getSnapshot()) write();
    await saver.settled();
    if (resetting) return saveQuery();
    // constraint: リセットの削除に失敗すると、待っていた保存は捨てられて failed が立たないので、保存していない SQL を書く
    if (!saver.failed.getSnapshot() && queryUnsaved.getSnapshot()) {
      write();
      await saver.settled();
      if (resetting) return saveQuery();
    }
    return saver.failed.getSnapshot() ? "failed" : "saved";
  };
  const save = coalesce<undefined, ManualSaveResult, ManualSaveResult>(
    saveQuery,
    (result) => result,
  );
  const pendingQuery = createStore<string | undefined>(undefined);
  const isDirty = () => databaseWritten.getSnapshot() || inTransaction.getSnapshot();
  const pending = createPendingReset({
    isDirty,
    apply: async ({ leaving }) => {
      // constraint: clear は待っているレコードを捨てるので、待ちの扱いを残さない
      unfinished = undefined;
      await saver.clear();
      if (leaving) return;
      version = project.version;
      hasSaved.set(false);
      savedAt.set(undefined);
      databaseChanged.set(false);
      queryUnsaved.set(false);
      query.set(initialQuery);
      // constraint: 保存した SQL を消せた後に書く。clear は、先に並んだ保存を捨てる
      const typed = pendingQuery.getSnapshot();
      if (typed === undefined || typed === initialQuery) return;
      query.set(typed);
      queryUnsaved.set(true);
      enqueue(typed);
    },
    onStart: () => pendingQuery.set(initialQuery),
    onEnd: () => pendingQuery.set(undefined),
  });
  // constraint: 確定待ちの間に DB の書き換えが分かったら、時間を待たずに確認に替える
  const askWhenDirty = () => {
    if (pending.state.getSnapshot() === "pending" && isDirty()) void pending.commit();
  };
  databaseWritten.subscribe(askWhenDirty);
  inTransaction.subscribe(askWhenDirty);
  return {
    status: database.status,
    phase: database.phase,
    fileName: project.open,
    query,
    running,
    executed,
    resets,
    setQuery: (sql) => {
      if (pending.state.getSnapshot() !== "none") {
        if (sql === pendingQuery.getSnapshot()) return;
        pendingQuery.set(sql);
        void pending.commit();
        return;
      }
      // 同じ値の通知を保存し直すと、戻した直後に消したレコードが作り直される
      if (resetting || sql === query.getSnapshot()) return;
      query.set(sql);
      queryUnsaved.set(true);
      enqueue(sql);
    },
    load: database.load,
    execute: async (sql) => {
      if (running.getSnapshot()) return { error: { message: "前の SQL を実行しています" }, ms: 0 };
      running.set(true);
      // constraint: 保存した SQL を消し終える前に実行しない
      if (pending.state.getSnapshot() !== "none" && !(await pending.commit())) {
        running.set(false);
        return undefined;
      }
      try {
        writtenMark?.beforeRequest();
        const wasInTransaction = inTransaction.getSnapshot();
        // トランザクションが開いている間は検出用の SQL を実行しない。BEGIN の直後の SET TRANSACTION は最初のクエリより前に呼ぶ必要があり、SELECT を挟むと 25001 で失敗するため
        const before = wasInTransaction ? undefined : await readWriteMark();
        const stopsBeforeRun = stops;
        // constraint: 保存しない DB は停止すると初期の状態に戻るので、SQL を送った後に停止したときは書き換えた扱いを足さない
        const reverted = () => writtenMark === undefined && stops !== stopsBeforeRun;
        let response: SqlResponse;
        executed.set(true);
        try {
          response = await database.run(sql);
        } catch (error) {
          txStartMark = undefined;
          inTransaction.set(false);
          if (!reverted()) markWritten();
          throw error;
        }
        const nowInTransaction = response.inTransaction === true;
        if (nowInTransaction) {
          if (!wasInTransaction) txStartMark = before;
          inTransaction.set(true);
        } else {
          const startMark = wasInTransaction ? txStartMark : before;
          txStartMark = undefined;
          inTransaction.set(false);
          const after = await readWriteMark();
          const check = checkWrite(startMark, after, written);
          const changed =
            check.kind === "written" ||
            (check.kind === "scan" && parseCommitted(await runOrUndefined(check.sql)));
          if (changed && !reverted()) {
            markWritten();
          } else if (!written) writtenMark?.unchanged();
        }
        shown.set({ id: (shown.getSnapshot()?.id ?? 0) + 1, response });
        return response;
      } finally {
        running.set(false);
        databaseChanged.set(true);
        bumpVersion();
      }
    },
    canSave,
    saveFailed: saver.failed,
    savedAt,
    save: async () => {
      if (pending.state.getSnapshot() !== "none" && !(await pending.commit())) return "failed";
      return save(undefined);
    },
    pendingReset: { ...pending, sqlQuery: pendingQuery },
    hasSaved,
    databaseChanged,
    queryUnsaved,
    databaseWritten,
    inTransaction,
    shown,
    databaseVersion,
    readSchema: () => readSchema(database),
    reset: () => {
      // constraint: DB を消せないときに保存した SQL だけが消えないよう、DB を先に消す
      resetting ??= clearDatabase()
        .then(() => {
          // constraint: 保存した SQL の削除を待つ間にほかのタブが書く written を消さないように、印は DB を消せた直後に消す
          // limit: DB の削除の完了からこの行までの間にほかのタブが書いた written は消える
          written = false;
          writtenMark?.reset();
          publishWritten();
          forgetTransaction();
          // constraint: clear は待っているレコードを捨てるので、待ちの扱いを残さない
          unfinished = undefined;
          return saver.clear();
        })
        .then(() => {
          version = project.version;
          hasSaved.set(false);
          savedAt.set(undefined);
          databaseChanged.set(false);
          queryUnsaved.set(false);
          query.set(initialQuery);
          resets.set(resets.getSnapshot() + 1);
          bumpVersion();
        })
        .finally(() => {
          resetting = undefined;
        });
      return resetting;
    },
  };
}

/** SqlSession を開いた結果。プロジェクトを開けなかったときは LoadFailed になる。 */
export type SqlSessionLoad = { kind: "opened"; session: SqlSession } | LoadFailed;

/**
 * ページの URL のクエリから、プロジェクトと保存した SQL を読んで SqlSession を返す。埋め込みの ID ごとに 1 つの SqlSession を作る。
 * React の use に渡すので、同じ埋め込みの ID には、同じ Promise を返す。
 */
export function createSessionOpener(
  loadProject: (search: string) => Promise<ProjectLoad<"sql">>,
  create: (project: SqlProject, persistence: SqlPersistence) => SqlSession = (
    project,
    persistence,
  ) => createSqlSession(project, undefined, persistence),
  openWorkspace: (scope: string | undefined) => Workspace<SqlRecord> = (scope) =>
    createWorkspace("sql", scope),
) {
  // loader は埋め込みの ID ごとに同じ Promise を返すので、その Promise をキーにする
  const opened = new WeakMap<Promise<ProjectLoad<"sql">>, Promise<SqlSessionLoad>>();
  return (search: string): Promise<SqlSessionLoad> => {
    const load = loadProject(search);
    const session =
      opened.get(load) ??
      load.then(async (result): Promise<SqlSessionLoad> => {
        if (result.kind === "failed") return result;
        const storage = openWorkspace(result.embedId ?? result.sample?.storageScope);
        const saved = await storage.load();
        return { kind: "opened", session: create(result.project, { saved, storage }) };
      });
    opened.set(load, session);
    return session;
  };
}
