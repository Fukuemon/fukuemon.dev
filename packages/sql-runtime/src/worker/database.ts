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
import {
  type ChannelLike,
  HANDOVER_WAIT_MS,
  TAKEOVER_TIMEOUT_MS,
  defaultChannel,
  isReleaseRequest,
} from "./takeover";
import {
  type DatabaseLock,
  type LockManagerLike,
  databaseLockName,
  holdDatabaseLock,
} from "./lock";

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
    /**
     * Web Worker を終了し、保存した DB を消す。次の load か run で、初期データの SQL から作り直す。
     * DB のロックを持たないときは先に取り、取れないときは Web Worker も DB も変えずに失敗する。消せないときも失敗する。
     */
    clear: () => Promise<void>;
    /**
     * 保存する DB を開くためのロックを取る。取れたロックは、ほかのタブに渡すか、ページが終わるまで持つ。保存しない DB では何もしない。
     * ほかのタブが持っているときは、その理由の error を返し、status が switched でなければ in-use にする。次の呼び出しで取り直す。
     */
    claim: () => Promise<SqlError | undefined>;
    /**
     * ロックを持つタブに DB を閉じるように合図を送り、ロックの列に並ぶ。取れたときは true を返し、onClaim の処理を終えている。
     * 5 秒で取れないときは false を返し、DB と status を変えない。保存しない DB では何もせず true を返す。
     */
    takeOver: () => Promise<boolean>;
    /** claim が要らないときと、ロックを取り終えたときは true である。 */
    claimed: () => boolean;
    /** ロックを取った直後、Web Worker を作る前に 1 回呼ぶ処理を足す。claim は処理が終わるのを待つ。 */
    onClaim: (listener: () => Promise<void>) => void;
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
  /** DB のロックに使う Web Locks。省くと navigator.locks を使う。 */
  locks?: () => LockManagerLike | undefined;
  /** DB を渡すように頼む合図の送り口。省くと BroadcastChannel を使う。 */
  channel?: (name: string) => ChannelLike | undefined;
};

/** Web Worker が止まったときに、待っている要求へ返すエラーの文。 */
export const STOPPED = "DB の Web Worker が止まりました";
const MALFORMED = `${STOPPED}: 形の違うメッセージが届きました`;
const CLEARED = "DB を初期の状態に戻しました";
/** DB を別のタブが使っていて断るときのエラーの文。 */
export const IN_USE = "DB は別のタブで使っています。この画面の「このタブで使う」を押してください。";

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
    case "shut":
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
 * 保存する DB では、Web Worker を作る前に DB のロックを取り、ほかのタブが持っているときは Web Worker を作らずに error を返す。
 * PGlite の読み込みか初期データの SQL が失敗したときは、Web Worker を捨て、次の要求で作り直す。
 * ロックを持つ間にほかのタブから期限まで HANDOVER_WAIT_MS 以上ある合図が届くと、status を switched にして新しい要求を断り、実行中の SQL を HANDOVER_WAIT_MS まで待ってから DB を閉じ、ロックを返す。SQL が終わらずに止めたときは、status に interrupted を足す。
 * Web Worker が異常終了したときと、形の違うメッセージが届いたときは、status を stopped にし、待っている要求に error を返す。次の要求で作り直す。保存しない DB の中身は、初期の状態に戻る。
 *
 * @param options - Web Worker の生成関数、初期 SQL、保存名と削除関数、Web Locks、合図の送り口
 * @returns Web Worker 上で動作する DB インスタンス
 */
export function createWorkerDatabase({
  createWorker,
  initialSql,
  storageName,
  deleteStorage = async () => undefined,
  locks = () => globalThis.navigator?.locks,
  channel = defaultChannel,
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
  let lockHeld = false;
  let claiming: Promise<SqlError | undefined> | undefined;
  const claimListeners: (() => Promise<void>)[] = [];
  let release: (() => void) | undefined;
  let signals: ChannelLike | undefined;
  let taking: Promise<boolean> | undefined;
  let handingOver: Promise<void> | undefined;
  let switching = false;
  let clearing: Promise<void> | undefined;
  let settleClose: () => void = () => undefined;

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
    settleClose();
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
        if (!switching) status.set({ kind: "ready" });
        resolve(undefined);
        return;
      case "shut":
        settleClose();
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

  const claimed = () => storageName === undefined || lockHeld;

  const refuse = (): SqlError => {
    if (status.getSnapshot().kind !== "switched") status.set({ kind: "in-use" });
    return { message: IN_USE };
  };

  /** Web Worker に DB を閉じさせる。HANDOVER_WAIT_MS で閉じないときは待つのをやめて true を返す。 */
  const closeWorker = () =>
    new Promise<boolean>((resolve) => {
      if (!worker) {
        resolve(false);
        return;
      }
      const timer = setTimeout(() => resolve(true), HANDOVER_WAIT_MS);
      settleClose = () => {
        clearTimeout(timer);
        resolve(false);
      };
      worker.postMessage({ type: "shutdown" });
    });

  const handOver = async () => {
    // constraint: 削除の途中でロックを返すと、次のタブが開いた DB が、後から削除される
    while (clearing) await clearing;
    switching = true;
    lockHeld = false;
    claiming = undefined;
    status.set({ kind: "switched" });
    const timedOut = await closeWorker();
    if (timedOut && pending.size + exchanges.size > 0) {
      status.set({ kind: "switched", interrupted: true });
    }
    discard(IN_USE);
    phase.set({ kind: "idle" });
    release?.();
    release = undefined;
    switching = false;
  };

  const openSignals = (name: string) => {
    if (signals) return signals;
    signals = channel(databaseLockName(name));
    signals?.addEventListener("message", (event) => {
      const data: unknown = event instanceof MessageEvent ? event.data : undefined;
      // constraint: 残りの時間が閉じる上限より短いと、閉じ終える前に頼んだタブが諦め、ここの未確定のトランザクションだけが取り消される
      if (!isReleaseRequest(data) || data.deadline - Date.now() < HANDOVER_WAIT_MS) return;
      if (!release || handingOver) return;
      handingOver = handOver().finally(() => {
        handingOver = undefined;
      });
    });
    return signals;
  };

  /** 取ったロックで DB を使える状態にする。 */
  const adopt = async (name: string, lock: DatabaseLock) => {
    await Promise.all(
      claimListeners.map((listener) =>
        listener().catch((error: unknown) => {
          console.error("DB のロックを取った後の処理が失敗した", error);
        }),
      ),
    );
    lockHeld = true;
    release = lock.release;
    if (release) openSignals(name);
    const { kind } = status.getSnapshot();
    if (kind === "in-use" || kind === "switched") status.set({ kind: "ready" });
  };

  const claim = (): Promise<SqlError | undefined> => {
    if (storageName === undefined || lockHeld) return Promise.resolve(undefined);
    if (taking) return taking.then((taken) => (taken ? undefined : refuse()));
    if (handingOver) return Promise.resolve(refuse());
    claiming ??= holdDatabaseLock(storageName, locks()).then(async (lock) => {
      if (!lock) {
        claiming = undefined;
        return refuse();
      }
      await adopt(storageName, lock);
      return undefined;
    });
    return claiming;
  };

  const requestLock = async (name: string) => {
    await handingOver;
    await claiming;
    if (lockHeld) return true;
    const manager = locks();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TAKEOVER_TIMEOUT_MS);
    const waiting = holdDatabaseLock(name, manager, abort.signal);
    // constraint: Web Locks が無いと相手のタブが閉じたかを知れないので、合図を送らない
    if (manager) {
      openSignals(name)?.postMessage({
        type: "release",
        deadline: Date.now() + TAKEOVER_TIMEOUT_MS,
      });
    }
    const lock = await waiting;
    clearTimeout(timer);
    if (!lock) return false;
    await adopt(name, lock);
    return true;
  };

  const takeOver = (): Promise<boolean> => {
    if (storageName === undefined) return Promise.resolve(true);
    taking ??= requestLock(storageName).finally(() => {
      taking = undefined;
    });
    return taking;
  };

  /** Web Worker を作って初期化する。読み込みの結果は resolve に渡す。 */
  const start = (resolve: (error: SqlError | undefined) => void) => {
    let created: WorkerLike;
    try {
      created = createWorker();
    } catch (error) {
      const failed = toSqlError(error);
      resolve(failed);
      failLoading(failed);
      return;
    }
    worker = created;
    // constraint: 捨てた Web Worker から遅れて届いたイベントで、作り直した Web Worker を壊さない
    const isCurrent = () => worker === created;
    const halt = (reason: string) => {
      // constraint: DB を渡す途中の停止は、切り替えたままにする
      if (!switching) status.set({ kind: "stopped", reason });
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
  };

  const boot = (): Promise<SqlError | undefined> => {
    if (booted) return booted;
    phase.set({ kind: "loading" });
    let resolve: (error: SqlError | undefined) => void = () => undefined;
    const opening = new Promise<SqlError | undefined>((settle) => {
      resolve = settle;
    });
    booted = opening;
    settleBoot = resolve;
    if (claimed()) start(resolve);
    else
      void claim().then((refused) => {
        // constraint: ロックを待つ間に clear で捨てた読み込みは、Web Worker を作らない
        if (booted !== opening) return;
        if (!refused) {
          start(resolve);
          return;
        }
        booted = undefined;
        phase.set({ kind: "idle" });
        resolve(refused);
      });
    return opening;
  };

  /** 読み込みを待ってから、今の Web Worker にメッセージを送る。読み込めないときは、その error を返す。 */
  const send = async <R>(
    waiting: Map<number, (response: R) => void>,
    toMessage: (id: number) => ToWorker,
    failed: (error: SqlError) => R,
  ): Promise<R> => {
    const error = await boot();
    if (error) return failed(error);
    if (switching) return failed({ message: IN_USE });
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
    claim,
    claimed,
    takeOver,
    onClaim: (listener) => {
      claimListeners.push(listener);
    },
    clear: async () => {
      // constraint: ロックを持つときは待たずに捨てる。待つと、呼んだ側の確認と削除の間に要求が入る
      if (!claimed()) {
        const refused = await claim();
        if (refused) throw new Error(refused.message);
      }
      discard(CLEARED);
      phase.set({ kind: "idle" });
      status.set({ kind: "ready" });
      if (storageName === undefined) return;
      const deletion = deleteStorage(storageName);
      const settled = () => {
        clearing = undefined;
      };
      clearing = deletion.then(settled, settled);
      await deletion;
    },
  };
}
