import type { PGlite, PGliteInterface } from "@electric-sql/pglite";

import { type SqlError, type SqlResponse, keepLastRows, runSql, toSqlError } from "../index";

/** 判定の SQL が返した最初の行。値はテキストの形式で、SQL の NULL は null になる。 */
export type ProbeRow = readonly (string | null)[];

/** メインスレッドから DB の Web Worker へ送るメッセージ。 */
export type ToWorker =
  | { type: "init"; initialSql?: string; dataDir?: string }
  | { type: "run"; id: number; sql: string }
  | { type: "exchange"; id: number; connection: string; message: Uint8Array }
  | { type: "close"; connection: string }
  | { type: "probe"; id: number; sql: string }
  | { type: "shutdown" };

/** DB の Web Worker からメインスレッドへ返すメッセージ。 */
export type FromWorker =
  | { type: "seeding" }
  | { type: "ready" }
  | { type: "init-failed"; error: SqlError }
  | { type: "response"; id: number; response: SqlResponse }
  | { type: "exchanged"; id: number; message: Uint8Array }
  | { type: "exchange-failed"; id: number; error: SqlError }
  | { type: "probed"; id: number; row?: ProbeRow }
  | { type: "shut" };

// constraint: PGliteInterface の型は isInTransaction を持たず any になるので、PGlite の型から取る(2026-12-23 に oxlint の診断で確認)
type Database = Pick<PGliteInterface, "exec" | "execProtocolRaw" | "close"> &
  Pick<PGlite, "isInTransaction">;

/** run の要求の接続の ID。ワイヤプロトコルの接続の ID は、ページのつなぎが振るので、この値と重ならない。 */
const SQL_PANE = "\u0000sql-pane";

/** 判定の要求の接続の ID。SQL のペインと同じ値にすると、開いたトランザクションの中で、先に並んだ要求を追い越す。 */
const PROBE = "\u0000probe";

/** DB を閉じる要求の接続の ID。 */
const SHUTDOWN = "\u0000shutdown";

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
/** ワイヤプロトコルの Sync のメッセージ。拡張クエリの区切りで、切れた接続が途中で残した拡張クエリを終わらせるときにも送る。 */
export const SYNC = new Uint8Array([SYNC_TAG, 0, 0, 0, LENGTH_FIELD_BYTES]);

// constraint: 単純 Query と無名の文は、接続の無名の準備済み文を消すので、判定には固有の名前の拡張クエリを使う(出典: https://www.postgresql.org/docs/current/protocol-flow.html#PROTOCOL-FLOW-EXT-QUERY)
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ERROR_RESPONSE = 0x45;
const NAME_RADIX = 36;
/** Math.random の文字列の、先頭の「0.」の長さ。 */
const FRACTION_START = 2;
const DATA_ROW = 0x44;

/**
 * ワイヤプロトコルのクライアントから送るメッセージを 1 つ組む。長さの欄には、長さの欄自身と本体を合わせたバイト数を入れる。
 *
 * @param tag - メッセージの種類を表す ASCII の 1 文字
 * @param parts - 本体のバイト列。渡した順につなげる
 * @returns 種類、長さ、本体の順に並べたバイト列
 */
export function wireMessage(tag: string, ...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, LENGTH_FIELD_BYTES);
  const message = new Uint8Array(1 + length);
  message[0] = tag.charCodeAt(0);
  new DataView(message.buffer).setInt32(1, length);
  let at = MESSAGE_HEADER_BYTES;
  for (const part of parts) {
    message.set(part, at);
    at += part.length;
  }
  return message;
}

const cString = (value: string) => encoder.encode(`${value}\0`);
const INT16_BYTES = 2;
const INT32_BYTES = 4;
const zeroInt16 = new Uint8Array(INT16_BYTES);
const zeroInt32 = new Uint8Array(INT32_BYTES);

/** 判定の SQL を、Sync まで 1 回で送るためのメッセージの列。 */
function probeMessage(sql: string): Uint8Array {
  // constraint: 利用者の準備済み文と重ならないように、判定ごとに乱数の名前を使う
  const statement = cString(
    `fukuemon_probe_${Math.random().toString(NAME_RADIX).slice(FRACTION_START)}`,
  );
  const parts = [
    wireMessage("P", statement, cString(sql), zeroInt16),
    wireMessage("B", cString(""), statement, zeroInt16, zeroInt16, zeroInt16),
    wireMessage("E", cString(""), zeroInt32),
    SYNC,
    // constraint: Execute が失敗すると Sync までが捨てられるので、文を閉じる Close は Sync の後に送る
    wireMessage("C", encoder.encode("S"), statement),
    SYNC,
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** 応答の最初の DataRow の値。ErrorResponse があるときと、DataRow が無いときは undefined を返す。 */
function probedRow(response: Uint8Array): ProbeRow | undefined {
  const view = new DataView(response.buffer, response.byteOffset, response.byteLength);
  let row: (string | null)[] | undefined;
  let at = 0;
  while (at + MESSAGE_HEADER_BYTES <= response.length) {
    const length = view.getInt32(at + 1);
    if (length < LENGTH_FIELD_BYTES) break;
    if (response[at] === ERROR_RESPONSE) return undefined;
    if (response[at] === DATA_ROW && !row) {
      row = [];
      let field = at + MESSAGE_HEADER_BYTES + INT16_BYTES;
      for (let n = view.getInt16(at + MESSAGE_HEADER_BYTES); n > 0; n -= 1) {
        const size = view.getInt32(field);
        field += INT32_BYTES;
        row.push(size < 0 ? null : decoder.decode(response.subarray(field, field + size)));
        field += Math.max(size, 0);
      }
    }
    at += 1 + length;
  }
  return row;
}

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
 * shutdown は、実行中の要求の終わりを待ち、待っている要求を捨て、開いたトランザクションを取り消して PGlite を閉じてから shut を返す。後のメッセージは受けない。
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
  let shutting = false;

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
        const index =
          owner === undefined || shutting ? 0 : jobs.findIndex((job) => job.connection === owner);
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

  const probeJob = (id: number, sql: string): Job => ({
    connection: PROBE,
    start: async (pg) => {
      let row: ProbeRow | undefined;
      try {
        row = pg && probedRow(await pg.execProtocolRaw(probeMessage(sql)));
      } catch (error) {
        console.error("DB の判定の SQL を実行できない", error);
      }
      post({ type: "probed", id, ...(row && { row }) });
    },
  });

  const shutdownJob: Job = {
    connection: SHUTDOWN,
    start: async (pg) => {
      await release(pg);
      try {
        await pg?.close();
      } catch (error) {
        console.error("DB を閉じられない", error);
      }
      post({ type: "shut" });
    },
  };

  return async (message: ToWorker): Promise<void> => {
    if (shutting) return;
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
      case "probe":
        enqueue(probeJob(message.id, message.sql));
        return;
      case "shutdown":
        shutting = true;
        for (const job of jobs) clearTimeout(job.timer);
        jobs.splice(0, jobs.length, shutdownJob);
        void pump();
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
