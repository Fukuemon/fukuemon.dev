import type { PGlite, PGliteInterface } from "@electric-sql/pglite";

import { type SqlError, type SqlResponse, keepLastRows, runSql, toSqlError } from "../index";

/** メインスレッドから DB の Web Worker へ送るメッセージ。 */
export type ToWorker =
  | { type: "init"; initialSql?: string; dataDir?: string }
  | { type: "run"; id: number; sql: string }
  | { type: "exchange"; id: number; connection: string; message: Uint8Array }
  | { type: "close"; connection: string };

/** DB の Web Worker からメインスレッドへ返すメッセージ。 */
export type FromWorker =
  | { type: "seeding" }
  | { type: "ready" }
  | { type: "init-failed"; error: SqlError }
  | { type: "response"; id: number; response: SqlResponse }
  | { type: "exchanged"; id: number; message: Uint8Array }
  | { type: "exchange-failed"; id: number; error: SqlError };

// constraint: PGliteInterface の型は isInTransaction を持たず any になるので、PGlite の型から取る(2026-12-23 に oxlint の診断で確認)
type Database = Pick<PGliteInterface, "exec" | "execProtocolRaw"> & Pick<PGlite, "isInTransaction">;

/** run の要求の接続の ID。ワイヤプロトコルの接続の ID は、ページのつなぎが振るので、この値と重ならない。 */
const SQL_PANE = "\u0000sql-pane";

/** ほかの接続のトランザクションの途中に来た run を、待たせる上限（ms）。 */
const RUN_WAIT_MS = 30_000;

/** ほかの接続のトランザクション待ちが上限時間を超えたときに `run` へ返すエラーメッセージ。 */
export const RUN_WAIT_FAILED =
  "ほかの接続のトランザクションが 30 秒で終わらなかったので、SQL を実行しませんでした";

/** DB に保存した印。初期データの SQL を流した DB に、DB のコメントとして書く。 */
const SEEDED_MARK = "fukuemon-playground:seeded";

const TERMINATE = 0x58;
const READY_FOR_QUERY = 0x5a;
const SYNC_TAG = 0x53;
const LENGTH_FIELD_BYTES = 4;
const MESSAGE_HEADER_BYTES = 1 + LENGTH_FIELD_BYTES;
const SYNC = new Uint8Array([SYNC_TAG, 0, 0, 0, LENGTH_FIELD_BYTES]);

/**
 * 応答のバイト列の、最後の ReadyForQuery のトランザクションの状態（`I`、`T`、`E`）。ReadyForQuery が無いときは undefined を返す。
 *
 * @param response - PGlite の `execProtocolRaw` が返したワイヤプロトコルのバイト列
 * @returns 最後の ReadyForQuery の状態文字。見つからなければ undefined
 */
export function lastTransactionStatus(response: Uint8Array): string | undefined {
  const view = new DataView(response.buffer, response.byteOffset, response.byteLength);
  let status: string | undefined;
  let at = 0;
  while (at + MESSAGE_HEADER_BYTES <= response.length) {
    const length = view.getInt32(at + 1);
    if (length < LENGTH_FIELD_BYTES) break;
    if (response[at] === READY_FOR_QUERY && at + MESSAGE_HEADER_BYTES < response.length) {
      status = String.fromCharCode(response[at + MESSAGE_HEADER_BYTES] ?? 0);
    }
    at += 1 + length;
  }
  return status;
}

type Job = {
  connection: string;
  start: (pg: Database | undefined) => Promise<void>;
  /** 待つ上限を超えたときに呼ぶ。上限の無い要求は持たない。 */
  expire?: () => void;
  timer?: ReturnType<typeof setTimeout>;
};

/**
 * Web Worker の中で、メインスレッドからのメッセージを受けて PGlite を動かす。
 * init で PGlite を作り、初めて作った DB に初期データの SQL を実行してから ready を返す。
 * run とワイヤプロトコルの要求は 1 つの列に並べ、1 つずつ PGlite に渡す。
 * トランザクションか拡張クエリの途中は、その接続の要求だけを通す。ほかの要求は待たせ、run だけは RUN_WAIT_MS で error を返す。
 *
 * @param create - `dataDir` を受けて PGlite インスタンスを作る関数
 * @param post - メインスレッドへメッセージを返す関数
 * @param options - `run` のトランザクション待ちの上限（ms）。省くと `RUN_WAIT_MS`
 * @returns `ToWorker` メッセージを 1 件処理する非同期ハンドラ
 */
export function createHandler(
  create: (dataDir: string | undefined) => Promise<Database>,
  post: (message: FromWorker) => void,
  { runWaitMs = RUN_WAIT_MS }: { runWaitMs?: number } = {},
) {
  let database: Promise<Database | undefined> = Promise.resolve(undefined);
  const jobs: Job[] = [];
  let owner: string | undefined;
  let running: string | undefined;
  const closing = new Set<string>();
  let pumping = false;

  /** 切れた接続が開いたままの拡張クエリとトランザクションを閉じ、列を空ける。 */
  const release = async (pg: Database | undefined) => {
    owner = undefined;
    if (!pg) return;
    try {
      await pg.execProtocolRaw(SYNC);
      if (pg.isInTransaction()) await pg.exec("rollback");
    } catch (error) {
      console.error("切れた接続のトランザクションを取り消せない", error);
    }
  };

  const pump = async () => {
    if (pumping) return;
    pumping = true;
    try {
      for (;;) {
        const index = owner === undefined ? 0 : jobs.findIndex((job) => job.connection === owner);
        const job = jobs[index];
        if (index < 0 || !job) break;
        jobs.splice(index, 1);
        clearTimeout(job.timer);
        running = job.connection;
        const pg = await database;
        try {
          await job.start(pg);
        } catch (error) {
          console.error("DB の要求を処理できない", error);
        }
        running = undefined;
        if (closing.delete(job.connection) && owner === job.connection) await release(pg);
      }
    } finally {
      pumping = false;
    }
  };

  const enqueue = (job: Job) => {
    if (job.expire) {
      const { expire } = job;
      job.timer = setTimeout(() => {
        const index = jobs.indexOf(job);
        if (index < 0) return;
        jobs.splice(index, 1);
        expire();
      }, runWaitMs);
    }
    jobs.push(job);
    void pump();
  };

  const runJob = (id: number, sql: string): Job => ({
    connection: SQL_PANE,
    start: async (pg) => {
      const ran: SqlResponse = pg
        ? keepLastRows(await runSql(pg, sql))
        : { error: { message: "DB を起動していません" }, ms: 0 };
      if (pg) owner = pg.isInTransaction() ? SQL_PANE : undefined;
      // constraint: 開いたままのトランザクションは、ほかの接続を待たせるので、画面に知らせる (docs/adr/shared-pglite.md)
      const response: SqlResponse = owner === SQL_PANE ? { ...ran, inTransaction: true } : ran;
      try {
        post({ type: "response", id, response });
      } catch (error) {
        // constraint: 結果に複製できない値があると postMessage が投げ、メインスレッドの run が解決しなくなる(出典: https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Structured_clone_algorithm)
        post({ type: "response", id, response: { error: toSqlError(error), ms: response.ms } });
      }
    },
    expire: () =>
      post({ type: "response", id, response: { error: { message: RUN_WAIT_FAILED }, ms: 0 } }),
  });

  const exchangeJob = (id: number, connection: string, message: Uint8Array): Job => ({
    connection,
    start: async (pg) => {
      if (!pg) {
        post({ type: "exchange-failed", id, error: { message: "DB を起動していません" } });
        return;
      }
      // constraint: PGlite は Terminate に ReadyForQuery を返さないので、渡すと接続が切れるまで列を持ち続ける(2026-12-02 に PGlite 0.5.16 の execProtocolRaw で確認)
      if (message[0] === TERMINATE) {
        post({ type: "exchanged", id, message: new Uint8Array() });
        return;
      }
      try {
        const response = await pg.execProtocolRaw(message);
        owner = lastTransactionStatus(response) === "I" ? undefined : connection;
        post({ type: "exchanged", id, message: response });
      } catch (error) {
        await release(pg);
        post({ type: "exchange-failed", id, error: toSqlError(error) });
      }
    },
  });

  return async (message: ToWorker): Promise<void> => {
    switch (message.type) {
      case "init":
        database = boot(create, message, post);
        await database;
        return;
      case "run":
        enqueue(runJob(message.id, message.sql));
        return;
      case "exchange":
        enqueue(exchangeJob(message.id, message.connection, message.message));
        return;
      case "close": {
        for (let index = jobs.length - 1; index >= 0; index -= 1) {
          if (jobs[index]?.connection === message.connection) jobs.splice(index, 1);
        }
        if (running === message.connection) closing.add(message.connection);
        else if (owner === message.connection) {
          // constraint: 取り消しは列の先頭に入れる。列の外で取り消すと、PGlite を待つ間にほかの要求が、切れた接続のトランザクションの中で動く
          jobs.unshift({ connection: message.connection, start: release });
          void pump();
        }
        return;
      }
    }
  };
}

async function isSeeded(pg: Database): Promise<boolean> {
  const [result] = await pg.exec(
    "select shobj_description(oid, 'pg_database') as mark from pg_database where datname = current_database()",
  );
  const row: { mark?: unknown } | undefined = result?.rows[0];
  return row?.mark === SEEDED_MARK;
}

/** 印の無い DB に流す SQL。保存する DB では、初期データの SQL の後に、同じ 1 回の実行で印を書く。 */
const seedSql = (initialSql: string | undefined, dataDir: string | undefined) =>
  `${initialSql ?? ""}${dataDir === undefined ? "" : `\n;\ncomment on database postgres is '${SEEDED_MARK}';`}`;

/**
 * 保存しない DB には、初期データの SQL を毎回流す。保存する DB には、印の無いとき（初めて作ったとき）だけ流す。
 * 初期データの SQL が後から変わっても、印のある DB には流さない。
 */
async function boot(
  create: (dataDir: string | undefined) => Promise<Database>,
  { initialSql, dataDir }: { initialSql?: string; dataDir?: string },
  post: (message: FromWorker) => void,
): Promise<Database | undefined> {
  let pg: Database;
  try {
    pg = await create(dataDir);
    if (dataDir !== undefined && (await isSeeded(pg))) {
      post({ type: "ready" });
      return pg;
    }
  } catch (error) {
    post({ type: "init-failed", error: toSqlError(error) });
    return undefined;
  }
  const seed = seedSql(initialSql, dataDir);
  if (seed.trim() !== "") {
    post({ type: "seeding" });
    const response = await runSql(pg, seed);
    if ("error" in response) {
      const text = `初期データの SQL が失敗しました: ${response.error.message}`;
      post({ type: "init-failed", error: { ...response.error, message: text } });
      return undefined;
    }
  }
  post({ type: "ready" });
  return pg;
}
