import type { PlaygroundProject } from "@fukuemon/playground-project";
import { describe, expect, it, vi } from "vitest";

import { nodeDefaultProject, sqlDefaultProject } from "../domain/project/defaults";
import { nodeHttpSample, postgresqlSample } from "../domain/samples/samples";
import type { PlaygroundTool, ProjectLoad } from "../infrastructure/project/project";
import { SQL_PANE_QUERY } from "../features/node-workspace/messages.logic";
import { createScreenOpener, defaultSampleFor, openNodeDatabaseSqlSession } from "./open";
import {
  fakeNodeSession,
  fakeWorkerSqlDatabase,
} from "../features/node-workspace/fake-session.adapter";
import { fakeSqlSession } from "../features/sql-workspace/fake-session.adapter";
import type { SqlRecord } from "../features/sql-workspace/sql-record.logic";
import type { Workspace } from "../infrastructure/persistence/workspace";
import type { createBrowserDatabase } from "@fukuemon/sql-runtime/worker";

const nodeSession = fakeNodeSession();
const sqlSession = fakeSqlSession();
const nodeDatabaseSession = fakeSqlSession({ fileName: "node-database.sql" });

const nodeProject = { ...nodeDefaultProject, database: false };
const nodeDatabaseProject = {
  ...nodeDefaultProject,
  database: true,
  initialSql: "CREATE TABLE t (id int);",
};

const setup = (load: ProjectLoad<PlaygroundTool>, { embedded }: { embedded?: boolean } = {}) => {
  const openNodeDatabaseSql = vi.fn(
    async (_load: Extract<ProjectLoad<"sql">, { kind: "opened" }>) => nodeDatabaseSession,
  );
  const loadProject = vi.fn(async (_search: string) => load);
  const openNode = vi.fn(
    (
      loadNode: (search: string) => Promise<ProjectLoad<"node">>,
      _options?: { embedded?: boolean },
    ) =>
      async (search: string) => {
        const loaded = await loadNode(search);
        return loaded.kind === "opened"
          ? ({ kind: "opened", session: nodeSession } as const)
          : loaded;
      },
  );
  const openSql = vi.fn((loadSql: (search: string) => Promise<ProjectLoad<"sql">>) => {
    return async (search: string) => {
      const loaded = await loadSql(search);
      return loaded.kind === "opened" ? ({ kind: "opened", session: sqlSession } as const) : loaded;
    };
  });
  const open = createScreenOpener({
    ...(embedded !== undefined && { embedded }),
    loadProject,
    openNode,
    openSql,
    openNodeDatabaseSql,
  });
  return { open, loadProject, openNode, openSql, openNodeDatabaseSql };
};

const opened = (project: PlaygroundProject, embedId = "abc123"): ProjectLoad<PlaygroundTool> => ({
  kind: "opened",
  project,
  embedId,
});

describe("defaultSampleFor", () => {
  it.each([
    ["", nodeHttpSample],
    ["?runtimes=node", nodeHttpSample],
    ["?runtimes=go", nodeHttpSample],
    ["?runtimes=sql", postgresqlSample],
  ])("%s では、そのサンプルを返す", (search, expected) => {
    expect(defaultSampleFor(search)).toBe(expected);
  });
});

describe("createScreenOpener", () => {
  it("node のプロジェクトを runtimes=node で開くと、Node のペインだけを出す", async () => {
    const { open } = setup(opened(nodeProject));
    await expect(open("?runtimes=node&project=abc123")).resolves.toMatchObject({
      kind: "node",
      session: nodeSession,
      panes: { node: true, sql: false },
    });
  });

  it("DB を使う node のプロジェクトを runtimes 無しで開くと、Node と SQL のペインを出す", async () => {
    const { open } = setup(opened(nodeDatabaseProject));
    await expect(open("?project=abc123")).resolves.toMatchObject({
      kind: "node",
      panes: { node: true, sql: true },
    });
  });

  it("PostgreSQL のサンプルを runtimes=sql で開くと、SQL のパネルだけを出し、トランザクションの案内を出さず、サンプルの名前を出す", async () => {
    const { open } = setup({
      kind: "opened",
      project: sqlDefaultProject,
      sample: postgresqlSample,
    });
    await expect(open("?runtimes=sql&sample=postgresql")).resolves.toMatchObject({
      kind: "sql",
      session: sqlSession,
      nodeDatabase: false,
      projectName: "PostgreSQL",
    });
  });

  it("サンプルを runtimes=sql で開くと、開いたサンプルを画面に渡す", async () => {
    const { open } = setup({
      kind: "opened",
      project: sqlDefaultProject,
      sample: postgresqlSample,
    });
    await expect(open("?runtimes=sql&sample=postgresql")).resolves.toMatchObject({
      sample: postgresqlSample,
    });
  });

  it("DB を使う node のサンプルを runtimes=sql で開くと、SQL のプロジェクトに作り替えても、元のサンプルを画面に渡す", async () => {
    const { open } = setup({
      kind: "opened",
      project: nodeDatabaseProject,
      sample: nodeHttpSample,
    });
    await expect(open("?runtimes=sql&sample=node-http")).resolves.toMatchObject({
      sample: nodeHttpSample,
    });
  });

  it("DB を使う node のプロジェクトを runtimes=sql で開くと、Node を起動せず、同じ DB の SQL のセッションを開く", async () => {
    const { open, openNodeDatabaseSql } = setup(opened(nodeDatabaseProject));
    await expect(open("?runtimes=sql&project=abc123")).resolves.toMatchObject({
      kind: "sql",
      session: nodeDatabaseSession,
      nodeDatabase: true,
    });
    expect(openNodeDatabaseSql).toHaveBeenCalledWith({
      kind: "opened",
      project: {
        tool: "sql",
        version: nodeDatabaseProject.version,
        files: { "query.sql": SQL_PANE_QUERY },
        open: "query.sql",
        initialSql: nodeDatabaseProject.initialSql,
      },
      embedId: "abc123",
    });
  });

  it.each([
    [
      "sql のプロジェクトを runtimes=node で開く",
      opened(sqlDefaultProject),
      "?runtimes=node&project=abc123",
    ],
    [
      "DB を使わない node のプロジェクトを runtimes=sql で開く",
      opened(nodeProject),
      "?runtimes=sql&project=abc123",
    ],
  ])("%sと、出せるペインが無いので failed を返す", async (_, load, search) => {
    const { open } = setup(load);
    await expect(open(search)).resolves.toEqual({
      kind: "failed",
      embedId: "abc123",
      reason: "not-found",
    });
  });

  it.each(["not-found", "unavailable"] as const)(
    "プロジェクトを読めないときは、読めなかった理由(%s)を付けて failed を返す",
    async (reason) => {
      const failed = { kind: "failed", embedId: "missing", reason } as const;
      const { open } = setup(failed);
      await expect(open("?project=missing")).resolves.toEqual(failed);
    },
  );

  it("同じ search には同じ Promise を返し、プロジェクトを 1 回だけ読む", () => {
    const { open, loadProject } = setup(opened(nodeProject));
    expect(open("?runtimes=node")).toBe(open("?runtimes=node"));
    expect(loadProject).toHaveBeenCalledTimes(1);
  });

  it("embedded を渡すと Node のセッションにだけ渡し、SQL だけの画面には渡さない", async () => {
    const { open, openNode, openSql } = setup(opened(nodeProject), { embedded: true });
    const screen = await open("?runtimes=node&project=abc123");
    const standalone = setup(opened(nodeProject));
    await standalone.open("?runtimes=node&project=abc123");

    expect({
      kind: screen.kind,
      node: openNode.mock.calls,
      sql: openSql.mock.calls,
      standaloneNode: standalone.openNode.mock.calls,
    }).toStrictEqual({
      kind: "node",
      node: [[expect.any(Function), { embedded: true }]],
      sql: [[expect.any(Function)]],
      standaloneNode: [[expect.any(Function), undefined]],
    });
  });
});

describe("openNodeDatabaseSqlSession", () => {
  it("Node の実行環境と同じ IndexedDB の DB を開き、入力欄の SQL を SQL のツールの保存先に保存する", async () => {
    const storage: Workspace<SqlRecord> = {
      load: async () => ({ kind: "empty" }),
      save: async () => undefined,
      clear: async () => undefined,
    };
    const createStorage = vi.fn(() => storage);
    const createDatabase = vi.fn((_options: Parameters<typeof createBrowserDatabase>[0]) =>
      fakeWorkerSqlDatabase(),
    );
    const session = await openNodeDatabaseSqlSession(
      {
        kind: "opened",
        project: { ...sqlDefaultProject, initialSql: "CREATE TABLE t (id int);" },
        embedId: "a/b",
      },
      { createDatabase, createStorage },
    );
    expect({
      storage: createStorage.mock.calls,
      database: createDatabase.mock.calls,
      databaseChanged: session.databaseChanged.getSnapshot(),
    }).toStrictEqual({
      storage: [["sql", "a/b"]],
      database: [[{ initialSql: "CREATE TABLE t (id int);", storageName: "node/a/b" }]],
      databaseChanged: true,
    });
  });
});
