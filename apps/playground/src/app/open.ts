import {
  type LoadFailed,
  type PlaygroundTool,
  type ProjectLoad,
  createProjectLoader,
} from "../infrastructure/project/project";
import { type Sample, nodeHttpSample, postgresqlSample } from "../domain/samples/samples";
import { createWorkspace } from "../infrastructure/persistence/workspace";
import { projectName } from "../domain/project/labels";
import { SQL_PANE_QUERY } from "../features/ide/session/messages.logic";
import {
  type Panes,
  type RuntimeSelection,
  panesFor,
  parseRuntimes,
  usesNode,
} from "../domain/runtime/runtimes";
import { type NodeSession, createNodeSessionOpener } from "../features/ide/session/session.adapter";
import { createDatabaseWrittenMark } from "../infrastructure/persistence/database-written-mark";
import { databaseStorageName } from "../features/ide/session/launch/session-database.adapter";
import {
  type SqlSession,
  createSessionOpener,
  createSqlSession,
} from "../features/sql-client/session.adapter";
import type { SqlRecord } from "../features/sql-client/sql-record.logic";
import { createBrowserDatabase } from "@fukuemon/sql-runtime/worker";

/** 画面を開いた結果。node は Node の実行環境のペインを、sql は SQL のパネルだけを出す。 */
export type ScreenLoad =
  | { kind: "node"; session: NodeSession; panes: Panes; selection: RuntimeSelection }
  | {
      kind: "sql";
      session: SqlSession;
      selection: RuntimeSelection;
      nodeDatabase: boolean;
      projectName: string;
      /** 開いたサンプル。記事のプロジェクトでは無い。 */
      sample?: Sample;
    }
  | LoadFailed;

/** `project` も `sample` も無いときに開くサンプル。Node の実行環境を起動するときは Node の、ほかは SQL のものにする。 */
export const defaultSampleFor = (search: string): Sample =>
  usesNode(parseRuntimes(search)) ? nodeHttpSample : postgresqlSample;

type Opened<T extends PlaygroundTool> = Extract<ProjectLoad<T>, { kind: "opened" }>;

type Openers = {
  /** 記事の埋め込みの枠か。真のときは Node のセッションにだけ渡し、SQL だけの画面には渡さない。 */
  embedded?: boolean;
  loadProject?: (search: string) => Promise<ProjectLoad<PlaygroundTool>>;
  openNode?: (
    loadProject: (search: string) => Promise<ProjectLoad<"node">>,
    options?: { embedded?: boolean },
  ) => ReturnType<typeof createNodeSessionOpener>;
  openSql?: (
    loadProject: (search: string) => Promise<ProjectLoad<"sql">>,
  ) => ReturnType<typeof createSessionOpener>;
  openNodeDatabaseSql?: (
    load: Extract<ProjectLoad<"sql">, { kind: "opened" }>,
  ) => Promise<SqlSession>;
};

/**
 * DB を使う node のプロジェクトを、`runtimes=sql` で開くときの SQL のプロジェクト。
 * Node の実行環境は起動せず、Node のコードと同じ IndexedDB の DB に SQL を送る。入力欄の SQL は、SQL のツールの保存先に保存する。
 */
const sqlOfNode = (
  load: Extract<ProjectLoad<"node">, { kind: "opened" }>,
): Extract<ProjectLoad<"sql">, { kind: "opened" }> => ({
  kind: "opened",
  project: {
    tool: "sql",
    version: load.project.version,
    files: { "query.sql": SQL_PANE_QUERY },
    open: "query.sql",
    ...(load.project.initialSql !== undefined && { initialSql: load.project.initialSql }),
  },
  ...(load.embedId !== undefined && { embedId: load.embedId }),
});

/**
 * DB を使う node のプロジェクトの、SQL のパネルだけのセッションを作る。
 * DB は Node の実行環境と同じ IndexedDB の DB を開き、入力欄の SQL は、SQL のツールの保存先の、同じ埋め込みの ID に保存する。
 */
export async function openNodeDatabaseSqlSession(
  load: Extract<ProjectLoad<"sql">, { kind: "opened" }>,
  {
    createDatabase = createBrowserDatabase,
    createStorage = createWorkspace<SqlRecord>,
  }: {
    createDatabase?: typeof createBrowserDatabase;
    createStorage?: typeof createWorkspace<SqlRecord>;
  } = {},
): Promise<SqlSession> {
  const storage = createStorage("sql", load.embedId);
  const storageName = databaseStorageName(load.embedId);
  return createSqlSession(
    load.project,
    (initialSql) =>
      createDatabase({
        ...(initialSql !== undefined && { initialSql }),
        ...(storageName !== undefined && { storageName }),
      }),
    {
      saved: await storage.load(),
      storage,
      keepsDatabase: true,
      ...(storageName !== undefined && { writtenMark: createDatabaseWrittenMark(storageName) }),
    },
  );
}

const defaultNodeOpener: NonNullable<Openers["openNode"]> = (load, options) =>
  createNodeSessionOpener(load, undefined, undefined, undefined, options);

/**
 * ページの URL の search params から、プロジェクトと `runtimes` を読み、出すペインと、そのペインが使うセッションを返す。
 * セッションはプロジェクトの tool で決め、出すペインは `runtimes` とプロジェクトが動かせるものの重なりにする。重なりが空のときは failed を返す。
 * React の use に渡すので、同じ search には同じ Promise を返す。
 */
export function createScreenOpener({
  embedded = false,
  loadProject = createProjectLoader(defaultSampleFor),
  openNode = defaultNodeOpener,
  openSql = createSessionOpener,
  openNodeDatabaseSql = openNodeDatabaseSqlSession,
}: Openers = {}) {
  const asNode = new Map<string, Promise<ProjectLoad<"node">>>();
  const asSql = new Map<string, Promise<ProjectLoad<"sql">>>();
  const node = openNode(
    (search) => asNode.get(search) ?? Promise.reject(new Error(search)),
    embedded ? { embedded: true } : undefined,
  );
  const sql = openSql((search) => asSql.get(search) ?? Promise.reject(new Error(search)));
  const screens = new Map<string, Promise<ScreenLoad>>();

  const openNodeScreen = async (search: string, load: Opened<"node">, panes: Panes) => {
    asNode.set(search, Promise.resolve(load));
    const result = await node(search);
    if (result.kind === "failed") return result;
    return {
      kind: "node",
      session: result.session,
      panes,
      selection: parseRuntimes(search),
    } as const;
  };

  const openSqlScreen = async (search: string, load: Opened<"sql">) => {
    asSql.set(search, Promise.resolve(load));
    const result = await sql(search);
    if (result.kind === "failed") return result;
    const selection = parseRuntimes(search);
    return {
      kind: "sql",
      session: result.session,
      selection,
      nodeDatabase: false,
      projectName: projectName(load),
      ...(load.sample && { sample: load.sample }),
    } as const;
  };

  // constraint: sqlOfNode は sample を持たない SQL のプロジェクトを作るので、sample は元の load から渡す
  const openNodeDatabaseScreen = async (search: string, load: Opened<"node">) => {
    const session = await openNodeDatabaseSql(sqlOfNode(load));
    return {
      kind: "sql",
      session,
      selection: parseRuntimes(search),
      nodeDatabase: true,
      projectName: projectName(load),
      ...(load.sample && { sample: load.sample }),
    } as const;
  };

  const open = async (search: string): Promise<ScreenLoad> => {
    const load = await loadProject(search);
    if (load.kind === "failed") return load;
    const panes = panesFor(parseRuntimes(search), load.project);
    const { project } = load;
    if (project.tool === "node" && panes.node)
      return openNodeScreen(search, { ...load, project }, panes);
    if (project.tool === "sql" && panes.sql) return openSqlScreen(search, { ...load, project });
    if (project.tool === "node" && panes.sql)
      return openNodeDatabaseScreen(search, { ...load, project });
    return { kind: "failed", embedId: load.embedId ?? "", reason: "not-found" };
  };

  return (search: string): Promise<ScreenLoad> => {
    const screen = screens.get(search) ?? open(search);
    screens.set(search, screen);
    return screen;
  };
}
