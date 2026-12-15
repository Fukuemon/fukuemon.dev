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
import { type RuntimeBridge, createRuntimeBridge } from "@fukuemon/runtime-bridge";

import type { LoadFailed, ProjectLoad } from "../../data/project/project";
import {
  type RecordStamp,
  type Workspace,
  type WorkspaceLoad,
  createSaver,
  createWorkspace,
} from "../../data/persistence/workspace";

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
  setQuery: (sql: string) => void;
  /** 初期の状態に戻した回数。入力欄は、増えたときに元に戻す履歴を消す。 */
  resets: Store<number>;
  /** PGlite の読み込みを始める。 */
  load: () => Promise<void>;
  /** SQL を実行し、結果を返す。実行中に呼んだときは、実行せずに error を返す。 */
  execute: (sql: string) => Promise<SqlResponse>;
  /** IndexedDB を読めず、入力欄の SQL を保存できないときは false である。 */
  canSave: boolean;
  /** 最後の保存が失敗したときは true である。 */
  saveFailed: Store<boolean>;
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
   * DB を変える SQL を実行したか。書き込みでトランザクション ID が振られ、取り消されずに確定したときに true に、初期の状態に戻すと false になる。
   * SELECT だけの実行や、ROLLBACK とエラーで取り消された書き込みでは変えない。振られたかや状態を読めないときは、変えた扱いにする。
   */
  databaseWritten: Store<boolean>;
  /**
   * トランザクションを開いたままにしているか。開いている間は true に、COMMIT、ROLLBACK、エラー時の自動ロールバック、初期の状態に戻す操作で false になる。
   */
  inTransaction: Store<boolean>;
  /** DB を消してから、途中の保存が終わるのを待って保存した SQL を消し、入力欄を初期の SQL に戻す。DB は、次に使うときに初期データで作り直す。DB を消せないときは失敗し、保存した SQL と入力欄を変えない。消している間の setQuery は無視し、reset を重ねて呼んだときは、同じ Promise を返す。 */
  reset: () => Promise<void>;
  /** 最後の実行の結果。id は実行ごとに増える。画面の配置が替わって結果の表を作り直しても、同じ結果を出すために持つ。 */
  shown: Store<{ id: number; response: SqlResponse } | undefined>;
  /** SQL を実行し終えるか、初期の状態に戻し終えるたびに増える数。テーブルの一覧は、増えたときに DB から読み直す。 */
  databaseVersion: Store<number>;
  /** DB のスキーマを読む。実行中かどうかと、DB を変えたかもしれないかの印を変えない。 */
  readSchema: () => Promise<SchemaResponse>;
};

/** IndexedDB に保存する 1 件。入力欄の SQL を、変えるたびに丸ごと置き換える。 */
export type SqlRecord = RecordStamp & { sql: string };

/** IndexedDB から読んだ値が、保存のレコードの形か。形でない値は、保存した SQL が無いときと同じに扱う。 */
function isSqlRecord(value: unknown): value is SqlRecord {
  if (typeof value !== "object" || value === null) return false;
  const { sql, version } = value as Partial<Record<keyof SqlRecord, unknown>>;
  return typeof sql === "string" && typeof version === "string";
}

export type SqlPersistence = {
  saved: WorkspaceLoad<SqlRecord>;
  storage: Workspace<SqlRecord>;
  now?: () => number;
  /** DB を IndexedDB に残すときは true にする。前に開いたときに DB を変えたかを知れないので、開いたときから変えた扱いにする。 */
  keepsDatabase?: boolean;
};

const noStorage: Workspace<SqlRecord> = {
  load: async () => ({ kind: "empty" }),
  save: async () => undefined,
  clear: async () => undefined,
};

/**
 * 書き込みでトランザクション ID が振られたかを読む SQL。次に振る ID と、開いているトランザクションに ID が振られているかを返す。
 * 実行の前後で次に振る ID が進んだときは、その範囲に aborted でない ID があるかを確認して確定した変更かを見分ける。
 */
const WRITE_PROBE_SQL =
  "select pg_snapshot_xmax(pg_current_snapshot())::text, pg_current_xact_id_if_assigned() is not null";

/** pg_xact_status で 1 度に走査するトランザクション ID の上限。超えるときは安全側に確定した変更ありとみなす。 */
const MAX_XID_SCAN = 1000n;

const xactCommittedSql = (startId: bigint, endId: bigint) =>
  `select exists (select 1 from generate_series(${startId}::bigint, ${endId}::bigint) as x where pg_xact_status(x::text::xid8) is distinct from 'aborted')`;

type SqlProject = Extract<ProjectLoad<"sql">, { kind: "opened" }>["project"];

export function createSqlSession(
  project: SqlProject,
  createDatabase: (initialSql?: string) => WorkerSqlDatabase = (initialSql) =>
    createBrowserDatabase(initialSql === undefined ? {} : { initialSql }),
  { saved, storage, now = Date.now, keepsDatabase = false }: SqlPersistence = {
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
  const saver = createSaver({
    ...storage,
    save: (next) =>
      storage.save(next).then(() => {
        hasSaved.set(canSave);
        // 後の変更が保存を待っているときは、保存していない扱いのままにする
        if (canSave && next.sql === query.getSnapshot()) queryUnsaved.set(false);
      }),
  });
  const databaseWritten = createStore(false);
  const inTransaction = createStore(false);
  let txStartMark: { next: string; assigned: boolean } | undefined;
  const readWriteMark = async () => {
    const response = await database.run(WRITE_PROBE_SQL).catch(() => undefined);
    const row = response && "results" in response ? response.results[0]?.rows[0] : undefined;
    return row && { next: String(row[0]), assigned: row[1] === true };
  };
  /** 進んだトランザクション ID の範囲に、aborted 以外のものがあるか。判定できないときは安全側に true を返す。 */
  const hasCommittedWrite = async (startNext: string, afterNext: string): Promise<boolean> => {
    let startId: bigint;
    let afterId: bigint;
    try {
      startId = BigInt(startNext);
      afterId = BigInt(afterNext);
    } catch {
      return true;
    }
    if (startId < 0n || afterId <= startId || afterId - startId > MAX_XID_SCAN) return true;
    const response = await database
      .run(xactCommittedSql(startId, afterId - 1n))
      .catch(() => undefined);
    const value = response && "results" in response ? response.results[0]?.rows[0]?.[0] : undefined;
    return typeof value === "boolean" ? value : true;
  };
  const running = createStore(false);
  const databaseChanged = createStore(keepsDatabase);
  const resets = createStore(0);
  const databaseVersion = createStore(0);
  const shown = createStore<{ id: number; response: SqlResponse } | undefined>(undefined);
  const bumpVersion = () => databaseVersion.set(databaseVersion.getSnapshot() + 1);
  // 消している間は、setQuery の保存を捨て、reset を重ねて呼んでも消す操作を 1 つにする
  let resetting: Promise<void> | undefined;
  return {
    status: database.status,
    phase: database.phase,
    fileName: project.open,
    query,
    running,
    resets,
    setQuery: (sql) => {
      // 同じ値の通知を保存し直すと、戻した直後に消したレコードが作り直される
      if (resetting || sql === query.getSnapshot()) return;
      query.set(sql);
      queryUnsaved.set(true);
      saver.save({ sql, version, savedAt: now() });
    },
    load: database.load,
    execute: async (sql) => {
      if (running.getSnapshot()) return { error: { message: "前の SQL を実行しています" }, ms: 0 };
      running.set(true);
      try {
        const wasInTransaction = inTransaction.getSnapshot();
        // トランザクションが開いている間は検出用の SQL を実行しない。BEGIN の直後の SET TRANSACTION は最初のクエリより前に呼ぶ必要があり、SELECT を挟むと 25001 で失敗するため
        const before = wasInTransaction ? undefined : await readWriteMark();
        let response: SqlResponse;
        try {
          response = await database.run(sql);
        } catch (error) {
          txStartMark = undefined;
          inTransaction.set(false);
          databaseWritten.set(true);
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
          if (!startMark || !after || after.assigned) {
            databaseWritten.set(true);
          } else if (
            after.next !== startMark.next &&
            !databaseWritten.getSnapshot() &&
            (await hasCommittedWrite(startMark.next, after.next))
          ) {
            databaseWritten.set(true);
          }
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
      resetting ??= database
        .clear()
        .then(() => saver.clear())
        .then(() => {
          version = project.version;
          hasSaved.set(false);
          databaseChanged.set(false);
          databaseWritten.set(false);
          txStartMark = undefined;
          inTransaction.set(false);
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
