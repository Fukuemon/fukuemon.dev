import type { PlaygroundTool } from "../project/project";
import { isNodeRecord, usableSql } from "./node-record.logic";
import { withoutExcludedFromSave } from "../../domain/project/save-rules.logic";

/** 保存するレコードに共通の、初期ファイルのバージョンと保存した時刻。 */
export type RecordStamp = { version: string; savedAt: number };

/** 保存したレコードの読み込みの結果。IndexedDB を読めないときは unavailable である。 */
export type WorkspaceLoad<T> =
  | { kind: "empty" }
  | { kind: "saved"; record: T }
  | { kind: "unavailable" };

/** 値と、値が変わったことの購読と、値を変える関数。 */
type Listenable<T> = {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => T;
  set: (value: T) => void;
};

/** 保存してあるレコードが、このタブが最後に読んだか書いた後に、別のタブで替えられたか消されたときの失敗。何も書いていない。stored は比べたときに保存してあったレコードで、消されていたときは undefined である。 */
export type SaveConflict = Error & { stored: unknown };

const saveConflicts = new WeakSet<Error>();

const saveConflict = (stored: unknown): SaveConflict => {
  const error = Object.assign(new Error("別のタブがレコードを替えた"), { stored });
  saveConflicts.add(error);
  return error;
};

/** 失敗が SaveConflict か。 */
export const isSaveConflict = (error: unknown): error is SaveConflict =>
  error instanceof Error && saveConflicts.has(error);

/** 消し方。force は、別のタブが保存したレコードも消す。 */
export type ClearOptions = { force?: boolean };

/** ブラウザに残す 1 件のレコードの読み書き。 */
export type Workspace<T> = {
  /** 保存してあるレコードの形は確かめないので、呼ぶ側が確かめる。 */
  load: () => Promise<WorkspaceLoad<unknown>>;
  /**
   * 保存してあるレコードを、丸ごと置き換える。IndexedDB を読めなかった後は、書き込まない。
   * 保存してある中身が、このタブが最後に読んだか書いたものとも record とも違うときは、書かずに SaveConflict で失敗する。
   * over を渡すと、このタブが最後に読んだか書いたものの代わりに over の中身と比べる。over の undefined は、レコードが無いことである。
   */
  save: (record: T, options?: { over: unknown }) => Promise<void>;
  /**
   * 保存してあるレコードを消す。IndexedDB を読めなかった後は、何もしない。待っている保存の後に消すため、createSaver の clear を通して呼ぶ。
   * 別のタブが保存したレコードがあるときは、force でなければ消さずに SaveConflict で失敗する。
   */
  clear: (options?: ClearOptions) => Promise<void>;
  /** 保存してあるレコードを読んで transform の結果に置き換える。このタブが最後に読んだ中身は替えない。レコードが無いか transform が undefined を返すと書かない。 */
  update?: (transform: (stored: unknown) => T | undefined) => Promise<void>;
  /** 別のタブが保存したレコードがあるか。別のタブがレコードを消しただけのときは false である。 */
  changedElsewhere?: () => Promise<boolean>;
};

const DATABASE = "fukuemon-playground";
const STORE = "workspaces";

/** 保存のキーの後ろの部分が無いとき（サンプルを足す前からある Node と SQL のサンプル）の値。埋め込みの ID の形（`a/b`）と重ならない。 */
const DEFAULT_KEY = "default";

/** 保存のキー。scope は、記事のプロジェクトでは埋め込みの ID、サンプルでは storageScope である。 */
export const workspaceKey = (tool: PlaygroundTool, scope: string | undefined) =>
  `${tool}:${scope ?? DEFAULT_KEY}`;

const request = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.addEventListener("success", () => resolve(req.result));
    req.addEventListener("error", () => reject(req.error));
  });

const openDatabase = (factory: IDBFactory) => {
  const req = factory.open(DATABASE, 1);
  req.addEventListener("upgradeneeded", () => req.result.createObjectStore(STORE));
  return request(req);
};

const sortKeys = (_key: string, value: unknown) =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;

/** 2 つのタブのレコードを比べる値。ファイルの中身と入力欄の SQL を比べ、保存した時刻と初期ファイルのバージョンは比べない。 */
const contentsOf = (record: unknown): string | undefined => {
  if (record === undefined) return undefined;
  if (isNodeRecord(record)) {
    const files = withoutExcludedFromSave(record.files);
    return JSON.stringify({ files, sql: usableSql(record.sql) }, sortKeys);
  }
  if (typeof record !== "object" || record === null) return JSON.stringify(record);
  return JSON.stringify({ ...record, savedAt: undefined, version: undefined }, sortKeys);
};

/**
 * 訪問者のファイルを、ツールの名前と、埋め込みの ID かサンプルの storageScope の組のキーで、play.fukuemon.dev の IndexedDB に保存する (apps/playground/adr/save-visitor-files.md)。
 * IndexedDB を読めないことは、ページを開いている間だけ持ち、その間は書き込まない。
 */
export function createWorkspace<T>(
  tool: PlaygroundTool,
  scope: string | undefined,
  factory: () => IDBFactory | undefined = () => globalThis.indexedDB,
): Workspace<T> {
  const key = workspaceKey(tool, scope);
  let database: Promise<IDBDatabase> | undefined;
  let unavailable = false;
  /** このタブが最後に読んだか書いた中身。レコードが無いときは undefined である。 */
  let seen: string | undefined;
  const connect = () => {
    const idb = factory();
    database ??= idb ? openDatabase(idb) : Promise.reject(new Error("IndexedDB が無い"));
    return database;
  };
  return {
    load: async () => {
      try {
        const db = await connect();
        const record = await request<unknown>(db.transaction(STORE).objectStore(STORE).get(key));
        seen = contentsOf(record);
        return record === undefined ? { kind: "empty" } : { kind: "saved", record };
      } catch {
        unavailable = true;
        return { kind: "unavailable" };
      }
    },
    save: async (record, options) => {
      const next = contentsOf(record);
      const expected = options ? contentsOf(options.over) : seen;
      await write((store, stored) => {
        const contents = contentsOf(stored);
        if (contents !== expected && contents !== next) throw saveConflict(stored);
        store.put(record, key);
      });
      if (!unavailable) seen = next;
    },
    clear: async ({ force = false } = {}) => {
      await write((store, stored) => {
        if (!force && stored !== undefined && contentsOf(stored) !== seen)
          throw saveConflict(stored);
        store.delete(key);
      });
      if (!unavailable) seen = undefined;
    },
    update: (transform) =>
      write((store, stored) => {
        const next = stored === undefined ? undefined : transform(stored);
        if (next !== undefined) store.put(next, key);
      }),
    changedElsewhere: async () => {
      if (unavailable) return false;
      const db = await connect();
      const stored = await request<unknown>(db.transaction(STORE).objectStore(STORE).get(key));
      return stored !== undefined && contentsOf(stored) !== seen;
    },
  };

  // constraint: 読む、比べる、書くを 1 つの readwrite のトランザクションで行う。分けると、同時に保存した 2 つのタブが互いに気づかない
  async function write(operation: (store: IDBObjectStore, stored: unknown) => void) {
    if (unavailable) return;
    const db = await connect();
    const transaction = db.transaction(STORE, "readwrite");
    const store = transaction.objectStore(STORE);
    let refused: unknown;
    const current = store.get(key);
    current.addEventListener("success", () => {
      try {
        operation(store, current.result);
      } catch (error) {
        refused = error;
        transaction.abort();
      }
    });
    // 容量の超過は commit のときに起きるので、トランザクションの終わりで結果を決める
    await new Promise<void>((resolve, reject) => {
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("abort", () => reject(refused ?? transaction.error));
      transaction.addEventListener("error", () => reject(transaction.error));
    });
  }
}

/** 保存の列。保存の途中に来たレコードは、最新の 1 件だけを持ち、保存が終わってから書く。 */
export type Saver<T> = {
  save: (record: T) => void;
  /** 待っているレコードを捨て、途中の保存が終わってから、保存してあるレコードを消す。 */
  clear: (options?: ClearOptions) => Promise<void>;
  /** 列に並べた保存が、成功か失敗で終わるまで待つ。 */
  settled: () => Promise<void>;
  /** 最後の保存が失敗したときは true である。次の保存が通ると false に戻る。 */
  failed: { subscribe: (onChange: () => void) => () => void; getSnapshot: () => boolean };
};

/**
 * Workspace への書き込みを 1 列に並べる。1 文字の入力ごとに書き込みを重ねないためと、消した後に古い保存が書き戻さないためである。
 */
export function createSaver<T>(workspace: Workspace<T>): Saver<T> {
  const failed = createStore(false);
  let queued: { record: T } | undefined;
  let tail = Promise.resolve();
  let draining = false;
  // clear の後に来た保存を、clear の前の列が書かないように、clear のたびに世代を進める
  let generation = 0;
  const drain = async (own: number) => {
    while (queued && own === generation) {
      const { record } = queued;
      queued = undefined;
      await workspace.save(record).then(
        () => failed.set(false),
        () => failed.set(true),
      );
    }
    if (own === generation) draining = false;
  };
  return {
    save: (record) => {
      queued = { record };
      if (draining) return;
      draining = true;
      const own = generation;
      tail = tail.then(() => drain(own));
    },
    clear: (options) => {
      queued = undefined;
      generation++;
      draining = false;
      const cleared = tail.then(async () => {
        await workspace.clear(options);
        failed.set(false);
      });
      tail = cleared.catch(() => undefined);
      return cleared;
    },
    settled: () => tail,
    failed,
  };
}

function createStore<T>(initial: T): Listenable<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    getSnapshot: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
  };
}
