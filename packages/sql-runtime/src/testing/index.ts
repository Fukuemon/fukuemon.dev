import { PGlite } from "@electric-sql/pglite";

import { withLosslessJson } from "../lossless-json";
import { DELETE_BLOCKED } from "../worker";
import { type WorkerLike, type WorkerSqlDatabase, createWorkerDatabase } from "../worker/database";
import { type FromWorker, SYNC, type ToWorker, createHandler } from "../worker/handler";
import { type LockManagerLike, databaseLockName, holdDatabaseLock } from "../worker/lock";
import { type ChannelLike, TAKEOVER_TIMEOUT_MS } from "../worker/takeover";

export { wireMessage } from "../worker/handler";

/** 同じプロセスで動かす DB と、ブラウザでは起こしにくい出来事を起こす操作。 */
export type InProcessDatabase = {
  database: WorkerSqlDatabase;
  /** Web Worker の異常終了を起こす。開いたトランザクションは取り消され、保存しない DB は中身も消える。 */
  stop: () => void;
  /** 次に作る Worker の PGlite の読み込みを失敗させる。 */
  failNextLoad: () => void;
  /** 次の clear の DB の削除を、DELETE_BLOCKED で失敗させる。 */
  failNextDelete: () => void;
  /** 呼んだ後の Worker からのメッセージを、返した関数を呼ぶまで届けない。stop か clear で捨てた Worker の分は届かない。 */
  hold: () => () => void;
  /**
   * 別のタブが DB を使っている状態にする。返した関数を呼ぶと、そのタブを閉じた状態にする。
   * この DB がロックを取る前に呼ぶ。保存しない DB には働かない。
   */
  useElsewhere: () => () => void;
  /** 別のタブが DB を渡すように頼む。この DB がロックを返すと解決し、返した関数を呼ぶと、そのタブを閉じた状態にする。 */
  takeElsewhere: () => Promise<() => void>;
};

/** ifAvailable と、列に並ぶ要求を扱う、同じプロセスの Web Locks。 */
function createQueuedLocks() {
  const held = new Set<string>();
  const queues = new Map<string, (() => void)[]>();

  const queued = (name: string, signal: AbortSignal) =>
    new Promise<void>((grant, reject) => {
      const queue = queues.get(name) ?? [];
      queues.set(name, queue);
      queue.push(grant);
      signal.addEventListener("abort", () => {
        const at = queue.indexOf(grant);
        if (at < 0) return;
        queue.splice(at, 1);
        reject(new Error("AbortError"));
      });
    });

  const locks: LockManagerLike = {
    request: async (name, options, callback) => {
      if (!held.has(name)) held.add(name);
      else if ("signal" in options) await queued(name, options.signal);
      else return callback(null);
      await callback({});
      const next = queues.get(name)?.shift();
      if (next) next();
      else held.delete(name);
    },
  };
  return { locks, held };
}

/** BroadcastChannel の代わりに、同じプロセスの送り口どうしでメッセージを届ける。 */
function createChannels() {
  const listening = new Map<string, Set<EventTarget>>();
  return (name: string): ChannelLike => {
    const peers = listening.get(name) ?? new Set<EventTarget>();
    listening.set(name, peers);
    const own = new EventTarget();
    peers.add(own);
    return {
      addEventListener: (type, listener) => own.addEventListener(type, listener),
      // constraint: BroadcastChannel と同じく、送った口には届けず、後で届ける
      postMessage: (data) => {
        for (const peer of peers) {
          if (peer === own) continue;
          queueMicrotask(() => peer.dispatchEvent(new MessageEvent("message", { data })));
        }
      },
    };
  };
}

/** 同じプロセスのタブどうしで使う、Web Locks と合図の送り口の代わり。held は取られているロックの名前である。 */
export function createInProcessTabs() {
  return { ...createQueuedLocks(), channel: createChannels() };
}

/** terminate の後は、DB への要求を実行せず、メッセージも届けない Web Worker。 */
function createInProcessWorker(
  open: () => Promise<PGlite>,
  held: () => (() => void)[] | undefined,
): WorkerLike & { crash: () => void } {
  const events = new EventTarget();
  let terminated = false;
  /** 終了した Worker の列に残る要求が、次の Worker の DB で実行されないようにする。 */
  const alive = <T>(operate: () => T) => {
    if (terminated) throw new Error("終了した Worker");
    return operate();
  };
  const post = (message: FromWorker) => {
    const deliver = () => {
      if (!terminated) events.dispatchEvent(new MessageEvent("message", { data: message }));
    };
    const queued = held();
    if (queued) queued.push(deliver);
    else deliver();
  };
  const handle = createHandler(async () => {
    const pg = await open();
    const { exec } = withLosslessJson(pg);
    return {
      exec: (sql, options) => alive(() => exec(sql, options)),
      execProtocolRaw: (message) => alive(() => pg.execProtocolRaw(message)),
      isInTransaction: () => pg.isInTransaction(),
      // constraint: PGlite は次の Worker が使う置き場を兼ねるので、閉じない
      close: async () => undefined,
    };
  }, post);
  return {
    addEventListener: (type, listener) => events.addEventListener(type, listener),
    postMessage: (message: ToWorker) => void handle(message),
    terminate: () => {
      terminated = true;
    },
    crash: () => events.dispatchEvent(new Event("error")),
  };
}

/** Worker を作り直しても中身が残る、IndexedDB の代わりの置き場。storageName が無いときは、毎回新しい DB を開く。 */
function createInProcessStorage(storageName: string | undefined) {
  let stored: Promise<PGlite> | undefined;
  let failDelete = false;
  let failLoad = false;
  return {
    open: async () => {
      if (failLoad) {
        failLoad = false;
        throw new Error("PGlite を読み込めない");
      }
      if (storageName === undefined) return PGlite.create();
      stored ??= PGlite.create();
      const pg = await stored;
      // constraint: 前の Worker が開いたままのトランザクションは、ブラウザでは Worker の終了で消える
      await pg.execProtocolRaw(SYNC);
      if (pg.isInTransaction()) await pg.exec("rollback");
      return pg;
    },
    remove: async () => {
      if (failDelete) {
        failDelete = false;
        throw new Error(DELETE_BLOCKED);
      }
      stored = undefined;
    },
    failNextLoad: () => {
      failLoad = true;
    },
    failNextDelete: () => {
      failDelete = true;
    },
  };
}

/**
 * Web Worker の代わりに同じプロセスで handler と PGlite を動かす、テスト用の DB。
 * storageName を渡すと、Worker を作り直しても同じ DB の中身を使う。
 *
 * @param options - 初期データの SQL と、保存する DB にするときの名前
 * @returns DB と、停止、削除の失敗、応答の保留を起こす操作
 * @example
 * const { database, stop } = createInProcessDatabase({ storageName: "node/a" });
 * await database.run("create table t (id int)");
 * stop();
 */
export function createInProcessDatabase({
  initialSql,
  storageName,
}: { initialSql?: string; storageName?: string } = {}): InProcessDatabase {
  const storage = createInProcessStorage(storageName);
  const tabs = createInProcessTabs();
  const lockName = databaseLockName(storageName ?? "");
  let crash: () => void = () => undefined;
  let held: (() => void)[] | undefined;

  const createWorker = (): WorkerLike => {
    const worker = createInProcessWorker(storage.open, () => held);
    crash = worker.crash;
    return worker;
  };

  const database = createWorkerDatabase({
    createWorker,
    locks: () => tabs.locks,
    channel: tabs.channel,
    ...(initialSql !== undefined && { initialSql }),
    ...(storageName !== undefined && {
      storageName,
      deleteStorage: storage.remove,
    }),
  });

  return {
    database,
    stop: () => crash(),
    failNextLoad: storage.failNextLoad,
    failNextDelete: storage.failNextDelete,
    useElsewhere: () => {
      tabs.held.add(lockName);
      return () => tabs.held.delete(lockName);
    },
    takeElsewhere: async () => {
      const waiting = holdDatabaseLock(storageName ?? "", tabs.locks, new AbortController().signal);
      tabs.channel(lockName).postMessage({
        type: "release",
        deadline: Date.now() + TAKEOVER_TIMEOUT_MS,
      });
      const lock = await waiting;
      return () => lock?.release?.();
    },
    hold: () => {
      const queued: (() => void)[] = [];
      held = queued;
      return () => {
        held = undefined;
        for (const deliver of queued) deliver();
      };
    },
  };
}
