import {
  type DatabaseStatus,
  type SqlDatabase,
  type SqlError,
  type SqlResponse,
  type Store,
  type WireProtocolDatabase,
  type WireResponse,
  toSqlError,
} from "../index";
import type { FromWorker, ProbeRow, ToWorker } from "./handler";

/** PGlite の読み込みの段階。画面は、読み込みの進み具合をこの値で出す。 */
export type LoadPhase =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "seeding" }
  | { kind: "ready" }
  | { kind: "failed"; error: SqlError };

/** createWorkerDatabase が使う Web Worker の操作。テストでは、同じ形の偽物を渡す。 */
export type WorkerLike = {
  postMessage: (message: ToWorker) => void;
  terminate: () => void;
  addEventListener: (type: "message" | "error", listener: (event: Event) => void) => void;
};

/** Web Worker 上の PGlite を操作する DB。SQL 実行、ワイヤプロトコル中継、読み込み段階の購読と初期化を持つ。 */
export type WorkerSqlDatabase = SqlDatabase &
  WireProtocolDatabase & {
    phase: Store<LoadPhase>;
    /** PGlite の読み込みを始める。読み込み中と読み込んだ後に呼んでも、Web Worker を 1 つしか作らない。 */
    load: () => Promise<void>;
    /** Web Worker を終了し、保存した DB を消す。次の load か run で、初期データの SQL から作り直す。消せないときは失敗する。 */
    clear: () => Promise<void>;
    /**
     * 書き換えの判定の SQL を実行し、最初の行を返す。接続の無名の準備済み文を消さない。
     * 開いたトランザクションがある間は、閉じるまで待つ。実行できなかったときと、行が無いときは undefined を返す。
     */
    probe: (sql: string) => Promise<ProbeRow | undefined>;
  };

/** `createWorkerDatabase` に渡す Web Worker 生成と永続化の設定。 */
export type WorkerDatabaseOptions = {
  createWorker: () => WorkerLike;
  initialSql?: string;
  /** DB を保存する名前。無いときは、DB をメモリにだけ置く。 */
  storageName?: string;
  /** storageName の DB を消す。storageName を渡すときに使う。 */
  deleteStorage?: (storageName: string) => Promise<void>;
};

const STOPPED = "DB の Web Worker が止まりました";
const MALFORMED = `${STOPPED}: 形の違うメッセージが届きました`;
const CLEARED = "DB を初期の状態に戻しました";

const isSqlError = (value: unknown): value is SqlError =>
  typeof value === "object" &&
  value !== null &&
  "message" in value &&
  typeof value.message === "string";

const isSqlResponse = (value: unknown): value is SqlResponse =>
  typeof value === "object" &&
  value !== null &&
  "ms" in value &&
  typeof value.ms === "number" &&
  (("results" in value && Array.isArray(value.results)) ||
    ("error" in value && isSqlError(value.error)));

/** Web Worker から届いた値が、FromWorker の種類と、その種類の必須の値を持つかを調べる。 */
const isFromWorker = (data: unknown): data is FromWorker => {
  if (typeof data !== "object" || data === null || !("type" in data)) return false;
  const hasId = "id" in data && typeof data.id === "number";
  switch (data.type) {
    case "seeding":
    case "ready":
      return true;
    case "init-failed":
      return "error" in data && isSqlError(data.error);
    case "response":
      return hasId && "response" in data && isSqlResponse(data.response);
    case "exchanged":
      return hasId && "message" in data && data.message instanceof Uint8Array;
    case "exchange-failed":
      return hasId && "error" in data && isSqlError(data.error);
    case "probed":
      return hasId && (!("row" in data) || Array.isArray(data.row));
    default:
      return false;
  }
};

type WritableStore<T> = Store<T> & { set: (value: T) => void };

function createStore<T>(initial: T): WritableStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    getSnapshot: () => value,
    set: (next) => {
      value = next;
      for (const listener of listeners) listener();
    },
  };
}

/**
 * PGlite を Web Worker で動かす DB。SQL のペインの run と、ワイヤプロトコルの exchange を受ける。Web Worker は、最初の load、run、exchange で作る。
 * PGlite の読み込みか初期データの SQL が失敗したときは、Web Worker を捨て、次の要求で作り直す。
 * Web Worker が異常終了したときと、形の違うメッセージが届いたときは、status を stopped にし、待っている要求に error を返す。次の要求で作り直す。保存しない DB の中身は、初期の状態に戻る。
 *
 * @param options - Web Worker の生成関数、初期 SQL、保存名と削除関数
 * @returns Web Worker 上で動作する DB インスタンス
 */
export function createWorkerDatabase({
  createWorker,
  initialSql,
  storageName,
  deleteStorage = async () => undefined,
}: WorkerDatabaseOptions): WorkerSqlDatabase {
  const status = createStore<DatabaseStatus>({ kind: "ready" });
  const phase = createStore<LoadPhase>({ kind: "idle" });
  const pending = new Map<number, (response: SqlResponse) => void>();
  const exchanges = new Map<number, (response: WireResponse) => void>();
  const probes = new Map<number, (row: ProbeRow | undefined) => void>();
  let worker: WorkerLike | undefined;
  let booted: Promise<SqlError | undefined> | undefined;
  let settleBoot: (error: SqlError) => void = () => undefined;
  let nextId = 0;

  // 実行を止める手段の元になる。保存しない DB は、Web Worker を作り直すと初期の状態に戻る
  const discard = (reason: string) => {
    worker?.terminate();
    worker = undefined;
    booted = undefined;
    settleBoot({ message: reason });
    for (const resolve of pending.values()) resolve({ error: { message: reason }, ms: 0 });
    pending.clear();
    for (const resolve of exchanges.values()) resolve({ error: { message: reason } });
    exchanges.clear();
    for (const resolve of probes.values()) resolve(undefined);
    probes.clear();
  };

  const failLoading = (error: SqlError) => {
    phase.set({ kind: "failed", error });
    discard(error.message);
  };

  const receive = (message: FromWorker, resolve: (error: SqlError | undefined) => void) => {
    switch (message.type) {
      case "seeding":
        phase.set({ kind: "seeding" });
        return;
      case "ready":
        phase.set({ kind: "ready" });
        status.set({ kind: "ready" });
        resolve(undefined);
        return;
      case "init-failed":
        resolve(message.error);
        failLoading(message.error);
        return;
      case "response":
        pending.get(message.id)?.(message.response);
        pending.delete(message.id);
        return;
      case "exchanged":
        exchanges.get(message.id)?.({ message: message.message });
        exchanges.delete(message.id);
        return;
      case "exchange-failed":
        exchanges.get(message.id)?.({ error: message.error });
        exchanges.delete(message.id);
        return;
      case "probed":
        probes.get(message.id)?.(message.row);
        probes.delete(message.id);
        return;
    }
  };

  const boot = (): Promise<SqlError | undefined> => {
    if (booted) return booted;
    phase.set({ kind: "loading" });
    let created: WorkerLike;
    try {
      created = createWorker();
    } catch (error) {
      const failed = toSqlError(error);
      failLoading(failed);
      return Promise.resolve(failed);
    }
    worker = created;
    booted = new Promise((resolve) => {
      settleBoot = resolve;
      // 捨てた Web Worker から遅れて届いたイベントで、作り直した Web Worker を壊さない
      const isCurrent = () => worker === created;
      const halt = (reason: string) => {
        status.set({ kind: "stopped", reason });
        phase.set({ kind: "idle" });
        resolve({ message: reason });
        discard(reason);
      };
      created.addEventListener("message", (event) => {
        if (!isCurrent()) return;
        const data: unknown = event instanceof MessageEvent ? event.data : undefined;
        if (isFromWorker(data)) receive(data, resolve);
        else halt(MALFORMED);
      });
      created.addEventListener("error", (event) => {
        if (!isCurrent()) return;
        const detail = "message" in event && typeof event.message === "string" ? event.message : "";
        halt(detail ? `${STOPPED}: ${detail}` : STOPPED);
      });
      created.postMessage({
        type: "init",
        ...(initialSql !== undefined && { initialSql }),
        ...(storageName !== undefined && { dataDir: storageName }),
      });
    });
    return booted;
  };

  /** 読み込みを待ってから、今の Web Worker にメッセージを送る。読み込めないときは、その error を返す。 */
  const send = async <R>(
    waiting: Map<number, (response: R) => void>,
    toMessage: (id: number) => ToWorker,
    failed: (error: SqlError) => R,
  ): Promise<R> => {
    const error = await boot();
    if (error) return failed(error);
    const current = worker;
    if (!current) return failed({ message: STOPPED });
    const id = nextId++;
    return new Promise<R>((resolve) => {
      waiting.set(id, resolve);
      current.postMessage(toMessage(id));
    });
  };

  return {
    status,
    phase,
    load: async () => {
      await boot();
    },
    run: (sql) =>
      send(
        pending,
        (id) => ({ type: "run", id, sql }),
        (error) => ({ error, ms: 0 }),
      ),
    exchange: (connection, message) =>
      send(
        exchanges,
        (id) => ({ type: "exchange", id, connection, message }),
        (error) => ({ error }),
      ),
    probe: (sql) =>
      send<ProbeRow | undefined>(
        probes,
        (id) => ({ type: "probe", id, sql }),
        () => undefined,
      ),
    close: (connection) => {
      // constraint: exchange と同じく読み込みを待ってから送る。すぐに送ると、先に呼んだ exchange を追い越して Web Worker に届く
      void booted?.then((error) => {
        if (!error) worker?.postMessage({ type: "close", connection });
      });
    },
    clear: async () => {
      discard(CLEARED);
      phase.set({ kind: "idle" });
      status.set({ kind: "ready" });
      if (storageName !== undefined) await deleteStorage(storageName);
    },
  };
}
