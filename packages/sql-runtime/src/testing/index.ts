import { PGlite } from "@electric-sql/pglite";

import { withLosslessJson } from "../lossless-json";
import { DELETE_BLOCKED } from "../worker";
import { type WorkerLike, type WorkerSqlDatabase, createWorkerDatabase } from "../worker/database";
import { type FromWorker, type ToWorker, createHandler } from "../worker/handler";

const SYNC = new Uint8Array([0x53, 0, 0, 0, 4]);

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
};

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
  let stored: Promise<PGlite> | undefined;
  let crash: () => void = () => undefined;
  let failDelete = false;
  let failLoad = false;
  let held: (() => void)[] | undefined;

  const open = async () => {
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
  };

  const createWorker = (): WorkerLike => {
    const events = new EventTarget();
    let terminated = false;
    /** 終了した Worker の列に残る要求が、次の Worker の DB で実行されないようにする。 */
    const alive = () => {
      if (terminated) throw new Error("終了した Worker");
    };
    const handle = createHandler(
      async () => {
        const pg = await open();
        const { exec } = withLosslessJson(pg);
        return {
          exec: (sql, options) => {
            alive();
            return exec(sql, options);
          },
          execProtocolRaw: (message) => {
            alive();
            return pg.execProtocolRaw(message);
          },
          isInTransaction: () => pg.isInTransaction(),
        };
      },
      (message: FromWorker) => {
        const deliver = () => {
          if (!terminated) events.dispatchEvent(new MessageEvent("message", { data: message }));
        };
        if (held) held.push(deliver);
        else deliver();
      },
    );
    crash = () => events.dispatchEvent(new Event("error"));
    return {
      addEventListener: (type, listener) => events.addEventListener(type, listener),
      postMessage: (message: ToWorker) => void handle(message),
      terminate: () => {
        terminated = true;
      },
    };
  };

  const database = createWorkerDatabase({
    createWorker,
    ...(initialSql !== undefined && { initialSql }),
    ...(storageName !== undefined && {
      storageName,
      deleteStorage: async () => {
        if (failDelete) {
          failDelete = false;
          throw new Error(DELETE_BLOCKED);
        }
        stored = undefined;
      },
    }),
  });

  return {
    database,
    stop: () => crash(),
    failNextLoad: () => {
      failLoad = true;
    },
    failNextDelete: () => {
      failDelete = true;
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
