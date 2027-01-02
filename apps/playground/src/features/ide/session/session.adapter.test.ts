import {
  BootError,
  type BootOptions,
  type FileContents,
  type OpenPort,
  type ProcessHandle,
  type ReadAllOptions,
  ReadLimitError,
  createOutputLog,
} from "@fukuemon/node-runtime";
import { createInProcessDatabase } from "@fukuemon/sql-runtime/testing";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import type { ProjectLoad } from "../../../infrastructure/project/project";
import { honoSample, nodeHttpSample, reactViteSample } from "../../../domain/samples/samples";
import type { Workspace, WorkspaceLoad } from "../../../infrastructure/persistence/workspace";
import {
  type NodeSession,
  type NodeSessionOptions,
  createNodeSession,
  createNodeSessionOpener,
} from "./session.adapter";
import { prepareNodeSwitch } from "./prepare-switch.adapter";
import { createDraftFiles } from "./save/draft-files.adapter";
import { createRecordSaver } from "./save/record-saver.adapter";
import { restartWithWorkdir } from "./launch/relaunch.adapter";
import {
  attachSaveWatch,
  READ_TIMEOUT_MS,
  SAVE_DELAY_MS,
  SAVE_MAX_DELAY_MS,
} from "./save/save-watch.adapter";
import { DISPOSE_TIMEOUT_MS } from "./launch/runtime-launch.adapter";
import type { NodeProject, RuntimeResult } from "./session-state.logic";
import type { LogLine } from "./launch/log-lines.logic";
import { forVisitor } from "./save/visitor-files.adapter";
import { createWorkspaceFiles } from "./save/workspace-files.adapter";
import { createStore } from "../../../shared/store/store";
import type { EditorDocument } from "../editor/CodeEditor.container";
import { syncFile } from "../editor/file-sync.adapter";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import type { NodeRecord } from "../../../infrastructure/persistence/node-record.logic";
import {
  PREVIOUS_EDIT_PENDING_MESSAGE,
  RESTART_READING_MESSAGE,
  SQL_PANE_QUERY,
} from "./messages.logic";
import { RESTART_READ, SAVE_LIMIT } from "../../../domain/project/save-rules.logic";
import { watchReloadMark } from "./launch/reload-mark.adapter";
import { present } from "../../../shared/lib/present.logic";
import { failingClear } from "../../../infrastructure/database/fake-reset-scenarios.adapter";
import { fakeStorage } from "../../../shared/lib/fake-storage.logic";
import {
  fakeInstance,
  fakeNodeSession,
  fakeRuntime as fakeNodeRuntime,
  fakeRuntimeFiles,
  fakeSessionState,
  fakeWorkerSqlDatabase,
} from "./fake-session.adapter";

const project: NodeProject = {
  ...nodeDefaultProject,
  version: "v1",
  files: { "index.js": "a", "package.json": "{}" },
  start: [
    { command: "node", args: ["auth.js"], name: "認可サーバー" },
    { command: "node", args: ["client.js"], name: "クライアント" },
  ],
};

/** 出力を足せる偽のプロセス。 */
type FakeHandle = ProcessHandle & { killed: boolean; output: ReturnType<typeof createOutputLog> };

const savedRecord: NodeRecord = { files: { "index.js": "b" }, version: "v1", savedAt: 1 };

/** 起動した実行環境の代わり。ファイルは text のマップで持ち、変更の通知はテストから出す。 */
function fakeRuntime(
  files: Readonly<Record<string, string>>,
  installExit: number | Promise<number>,
) {
  const contents = new Map(Object.entries(files));
  /** シンボリックリンクのパス。readAll は kind を other にして返す。 */
  const links = new Set<string>();
  const calls: string[] = [];
  const listeners = new Set<(paths: readonly string[]) => void>();
  const handles: FakeHandle[] = [];
  const handle = (exit: Promise<number>) => {
    let finish: (code: number) => void = () => undefined;
    const created: FakeHandle = {
      hasListened: () => false,
      listenedPorts: () => [],
      id: String(handles.length),
      killed: false,
      output: createOutputLog(),
      write: vi.fn(),
      resize: vi.fn(),
      kill: () => {
        created.killed = true;
        finish(130);
      },
      exit: Promise.race([exit, new Promise<number>((resolve) => (finish = resolve))]),
    };
    handles.push(created);
    return created;
  };
  // 除くディレクトリは読み、上限は数だけを見る。除くディレクトリの絞り込みは、session が受け取った後にもう 1 度行う
  const readAll = vi.fn(async (options?: ReadAllOptions): Promise<readonly FileContents[]> => {
    if (options?.limit && contents.size > options.limit.files) throw new ReadLimitError();
    return [...contents].map(([path, text]) => ({
      path,
      kind: links.has(path) ? "other" : "file",
      size: text.length,
      text,
    }));
  });
  const ports = createStore<readonly OpenPort[]>([]);
  const openPort = (port: number) => {
    if (ports.getSnapshot().some((open) => open.port === port)) return;
    ports.set([...ports.getSnapshot(), { port, url: "", relayUrl: "", sandbox: "", allow: "" }]);
  };
  const closePort = (port: number) =>
    ports.set(ports.getSnapshot().filter((open) => open.port !== port));
  const runtime = fakeNodeRuntime({
    ports: Object.assign(ports, { attachPreview: () => () => undefined }),
    files: fakeRuntimeFiles({
      changes: {
        subscribe: (onChange: (paths: readonly string[]) => void) => {
          listeners.add(onChange);
          return () => listeners.delete(onChange);
        },
      },
      // constraint: 実行環境と同じく、無い記録の読み込みは失敗させる
      read: vi.fn(async (path: string) => {
        const text = contents.get(path);
        if (text === undefined && path.startsWith("node_modules/")) throw new Error("ENOENT");
        return text ?? "";
      }),
      readAll,
      write: vi.fn(async (path: string, text: string) => {
        contents.set(path, text);
      }),
      createDirectory: vi.fn(async () => undefined),
      rename: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
    }),
    processes: {
      ...fakeNodeRuntime().processes,
      get: (id: string) => handles.find((created) => created.id === id),
      startShell: vi.fn(async () => {
        calls.push("shell");
        return handle(new Promise(() => undefined));
      }),
      start: vi.fn(
        async (command: string, args: readonly string[], options?: { name?: string }) => {
          calls.push(`${command} ${args.join(" ")} (${options?.name})`);
          // 起動のコマンドは終了しない。終了を待つと、次のコマンドが起動しない
          return handle(
            command === "npm" ? Promise.resolve(installExit) : new Promise<number>(() => undefined),
          );
        },
      ),
    },
    dispose: vi.fn(async () => {
      calls.push("dispose");
    }),
  });
  return {
    runtime,
    calls,
    contents,
    links,
    readAll,
    handles,
    openPort,
    closePort,
    /** 実行環境の中のコマンドがファイルを書いたときと同じく、中身を変えて通知を出す。 */
    change: (path: string, text?: string) => {
      if (text !== undefined) contents.set(path, text);
      for (const listener of listeners) listener([path]);
    },
  };
}

type Fake = ReturnType<typeof fakeRuntime>;

/** port を待ち受けの一覧に足してから、その画面の読み込みが成功したことを知らせる。 */
const showScreen = (session: NodeSession, fake: Fake, port = 3000) => {
  fake.openPort(port);
  session.markScreenShown(port);
};

function fakeWorkspace() {
  const saves: NodeRecord[] = [];
  const workspace = {
    load: async () => ({ kind: "empty" }) as const,
    save: vi.fn(async (record: NodeRecord) => {
      saves.push(record);
    }),
    clear: vi.fn(async () => undefined),
  } satisfies Workspace<NodeRecord>;
  return { workspace, saves };
}

/** ページの PGlite の代わり。作ったときのオプションと、呼んだ順を記録する。 */
function fakeDatabases(events: string[] = []) {
  const created: Parameters<NonNullable<NodeSessionOptions["createDatabase"]>>[0][] = [];
  const clears: ReturnType<typeof vi.fn<() => Promise<void>>>[] = [];
  const createDatabase = vi.fn((options: (typeof created)[number]) => {
    created.push(options);
    const clear = vi.fn(async () => {
      events.push("clear");
    });
    clears.push(clear);
    return fakeWorkerSqlDatabase({ clear });
  });
  return { createDatabase, created, events, clears };
}

/** runtime-bridge の代わり。登録と ready の待ちを events に記録する。held のときは、ready は release を呼ぶまで解決しない。 */
function fakeBridge(events: string[] = [], { held = false } = {}) {
  let release: () => void = () => undefined;
  const gate = held ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve();
  const bridge = {
    register: vi.fn((kind: string) => {
      events.push(`register ${kind}`);
      let unregistered = false;
      return () => {
        if (unregistered) return;
        unregistered = true;
        events.push(`unregister ${kind}`);
      };
    }),
    ready: vi.fn(async () => {
      events.push("ready");
      await gate;
    }),
    dispose: vi.fn(),
  } satisfies NonNullable<NodeSessionOptions["bridge"]>;
  return { bridge, events, release: () => release() };
}

/** npm install の終了コード。関数のときは、起動のたびに呼ぶ。 */
type InstallExit = number | Promise<number> | (() => number | Promise<number>);

function setup(
  saved: WorkspaceLoad<unknown> = { kind: "empty" },
  {
    installExit = 0,
    database = false,
    reloaded = false,
    workdir = () => ({}),
    events = [],
  }: {
    installExit?: InstallExit;
    database?: boolean;
    reloaded?: boolean;
    /** 起動のたびに、作業ディレクトリに足すファイル。 */
    workdir?: () => Readonly<Record<string, string>>;
    /** つなぎの登録と DB の削除を、呼んだ順に足す。 */
    events?: string[];
  } = {},
) {
  const runtimes: Fake[] = [];
  const booted: BootOptions["files"][] = [];
  const boot = vi.fn(async ({ files }: BootOptions) => {
    booted.push(files);
    const fake = fakeRuntime(
      { ...files, ...workdir() },
      typeof installExit === "function" ? installExit() : installExit,
    );
    runtimes.push(fake);
    return fake.runtime;
  });
  const { workspace, saves } = fakeWorkspace();
  const databases = fakeDatabases(events);
  const { bridge } = fakeBridge(events);
  const session = createNodeSession({
    project: database ? { ...project, database: true } : project,
    saved,
    storage: workspace,
    embedId: "oauth/demo",
    reloaded,
    boot,
    createDatabase: databases.createDatabase,
    bridge,
    now: () => 9,
  });
  const visitor = async () => {
    const result = await session.runtime.getSnapshot();
    if (result.kind !== "running") throw new Error("起動していない");
    return result.runtime;
  };
  const editorFiles = async () => {
    const result = await session.runtime.getSnapshot();
    if (result.kind !== "running" || !result.editorFiles) throw new Error("起動していない");
    return result.editorFiles;
  };
  const running = async () => {
    const result = await session.runtime.getSnapshot();
    if (result.kind !== "running") throw new Error("起動していない");
    return result;
  };
  const log = async () => (await running()).log;
  const terminal = async () => (await running()).terminal;
  const latest = () => {
    const fake = runtimes.at(-1);
    if (!fake) throw new Error("起動していない");
    return fake;
  };
  return {
    session,
    workspace,
    saves,
    runtimes,
    booted,
    boot,
    visitor,
    editorFiles,
    log,
    terminal,
    latest,
    databases,
    bridge,
  };
}

/** 保存のための読み込みを始め、終わらせずに止める。破棄も止める。返す関数で、それぞれを終わらせる。 */
const holdSaveReadAndDispose = async (fake: Fake, stale: Record<string, string>) => {
  let finishRead: () => void = () => undefined;
  fake.readAll.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishRead = () =>
          resolve(
            Object.entries(stale).map(([path, text]) => ({
              path,
              kind: "file",
              size: text.length,
              text,
            })),
          );
      }),
  );
  let release: () => void = () => undefined;
  vi.mocked(fake.runtime.dispose).mockReturnValueOnce(
    new Promise<void>((resolve) => (release = resolve)),
  );
  fake.change("index.js");
  await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
  return { finishRead: () => finishRead(), release: () => release() };
};

/** 起動と、起動の後のプロセスの起動が終わるまで進める。 */
const settle = async (session: NodeSession) => {
  await session.runtime.getSnapshot();
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("起動", () => {
  it("保存したファイルが無いときは、初期ファイルで起動し、シェル、npm install、起動のコマンドの順に起動する", async () => {
    const { session, booted, latest } = setup();
    await settle(session);
    expect({ booted, calls: latest().calls }).toStrictEqual({
      booted: [project.files],
      calls: [
        "shell",
        "npm install --ignore-scripts (npm install)",
        "node auth.js (認可サーバー)",
        "node client.js (クライアント)",
      ],
    });
  });

  it("npm install が失敗したときは、起動のコマンドを実行しない", async () => {
    const { session, latest } = setup({ kind: "empty" }, { installExit: 1 });
    await settle(session);
    expect(latest().calls).toStrictEqual(["shell", "npm install --ignore-scripts (npm install)"]);
  });

  it("保存したファイルがあるときは、保存したファイルで起動し、起動のコマンドを実行しない", async () => {
    const { session, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    expect({ booted, calls: latest().calls }).toStrictEqual({
      booted: [savedRecord.files],
      calls: ["shell", "npm install --ignore-scripts (npm install)"],
    });
  });

  it("IndexedDB を読めないときは、初期ファイルで起動し、canSave を false にする", async () => {
    const { session, booted } = setup({ kind: "unavailable" });
    await settle(session);
    expect({ booted, canSave: session.canSave }).toStrictEqual({
      booted: [project.files],
      canSave: false,
    });
  });

  it.each([
    [
      "記事から開き、初期データの SQL がある",
      { initialSql: "create table t ();" },
      "oauth/demo",
      { initialSql: "create table t ();", storageName: "node/oauth/demo" },
    ],
    ["記事から開いていない", {}, undefined, {}],
  ])(
    "DB を使うプロジェクトで%sときは、DB を 1 つだけ作って登録し、起動には DB の接続先だけを渡す",
    async (_, extra, embedId, expectedDatabase) => {
      const { workspace } = fakeWorkspace();
      const boot = vi.fn(async ({ files }: BootOptions) => fakeRuntime(files, 0).runtime);
      const databases = fakeDatabases();
      const { bridge } = fakeBridge();
      const session = createNodeSession({
        project: { ...project, database: true, ...extra },
        saved: { kind: "saved", record: savedRecord },
        storage: workspace,
        ...(embedId !== undefined && { embedId }),
        boot,
        createDatabase: databases.createDatabase,
        bridge,
      });
      await settle(session);
      await session.restart();
      expect({
        boots: boot.mock.calls,
        created: databases.created,
        registered: bridge.register.mock.calls.map(([kind]) => kind),
        exposed: session.database !== undefined,
      }).toStrictEqual({
        boots: [
          [{ files: savedRecord.files, database: true }],
          [{ files: savedRecord.files, database: true }],
        ],
        created: [expectedDatabase],
        registered: ["sql", "node", "node"],
        exposed: true,
      });
    },
  );

  it("DB を使わないプロジェクトでは、DB を作らない", async () => {
    const { session, databases, bridge } = setup();
    await settle(session);
    expect({
      created: databases.created,
      registered: bridge.register.mock.calls.map(([kind]) => kind),
      database: session.database,
    }).toStrictEqual({ created: [], registered: ["node"], database: undefined });
  });

  it("起動のコマンドは、DB の中継が待ち受けるまで起動しない", async () => {
    const { workspace } = fakeWorkspace();
    const runtimes: Fake[] = [];
    const { bridge, release } = fakeBridge([], { held: true });
    const session = createNodeSession({
      project: { ...project, database: true },
      saved: { kind: "empty" },
      storage: workspace,
      boot: async ({ files }) => {
        const fake = fakeRuntime(files, 0);
        runtimes.push(fake);
        return fake.runtime;
      },
      createDatabase: fakeDatabases().createDatabase,
      bridge,
    });
    await settle(session);
    const before = [...(runtimes[0]?.calls ?? [])];
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect({ before, after: runtimes[0]?.calls }).toStrictEqual({
      before: ["shell", "npm install --ignore-scripts (npm install)"],
      after: [
        "shell",
        "npm install --ignore-scripts (npm install)",
        "node auth.js (認可サーバー)",
        "node client.js (クライアント)",
      ],
    });
  });

  it.each([
    ["文字列でない中身", { files: { "a.js": 1 }, version: "v1" }],
    ["親の階層を含むパス", { files: { "../a.js": "a" }, version: "v1" }],
    ["__proto__ のパス", JSON.parse('{"files":{"__proto__":"a"},"version":"v1"}')],
    ["文字列でない version", { files: {}, version: 1 }],
    ["ファイルとディレクトリが同じ名前のパス", { files: { a: "x", "a/b": "y" }, version: "v1" }],
    ["オブジェクトでない値", "x"],
  ])(
    "保存したレコードが %s を持つときは、保存したファイルが無いときと同じに扱う",
    async (_, record) => {
      const { session, booted, saves } = setup({ kind: "saved", record });
      await settle(session);
      expect({ booted, hasSaved: session.hasSaved.getSnapshot(), saves }).toStrictEqual({
        booted: [project.files],
        hasSaved: false,
        saves: [],
      });
    },
  );

  it("保存したバージョンがプロジェクトと違うときは、versionChanged を true にする", async () => {
    const { session } = setup({ kind: "saved", record: { ...savedRecord, version: "v0" } });
    await settle(session);
    expect(session.versionChanged.getSnapshot()).toBe(true);
  });

  it("サンプルを開くと、開いたサンプルを session.sample に持つ", async () => {
    const { workspace } = fakeWorkspace();
    const session = createNodeSession({
      project,
      saved: { kind: "empty" },
      storage: workspace,
      sample: nodeHttpSample,
      boot: async ({ files }) => fakeRuntime(files, 0).runtime,
    });
    await settle(session);
    expect(session.sample).toBe(nodeHttpSample);
  });

  it("Hono のサンプルが JavaScript だった版で保存した一式をそのまま起動し、versionChanged を true にしない", async () => {
    const files = { "package.json": "{}", "src/index.js": "", "src/data.js": "// 書き換え\n" };
    const { workspace } = fakeWorkspace();
    const booted: unknown[] = [];
    assert(honoSample.project.tool === "node");
    const session = createNodeSession({
      project: honoSample.project,
      saved: { kind: "saved", record: { files, version: "sample-1", savedAt: 1 } },
      storage: workspace,
      sample: honoSample,
      boot: async (options) => {
        booted.push(options.files);
        return fakeRuntime(options.files, 0).runtime;
      },
    });
    await settle(session);
    expect({ booted, versionChanged: session.versionChanged.getSnapshot() }).toStrictEqual({
      booted: [files],
      versionChanged: false,
    });
  });

  it("記事から開いていないプロジェクトでは、保存したバージョンが違っても versionChanged を true にしない", async () => {
    const { workspace } = fakeWorkspace();
    const session = createNodeSession({
      project,
      saved: { kind: "saved", record: { ...savedRecord, version: "v0" } },
      storage: workspace,
      boot: async ({ files }) => fakeRuntime(files, 0).runtime,
    });
    await settle(session);
    expect(session.versionChanged.getSnapshot()).toBe(false);
  });

  it("保存したレコードに保存しないパスがあるときは、除いたファイルで起動し、除いた後のレコードを書き直す", async () => {
    const record = {
      ...savedRecord,
      files: { "index.js": "b", ".env": "TOKEN=x", "dist/a.js": "d" },
    };
    const { session, booted, saves } = setup({ kind: "saved", record });
    await settle(session);
    expect({ booted, saved: saves.map((saved) => saved.files) }).toStrictEqual({
      booted: [{ "index.js": "b" }],
      saved: [{ "index.js": "b" }],
    });
  });

  it("書き直しが失敗したときは、次の変更で、読んだファイルのレコードを書く", async () => {
    const { workspace, saves } = fakeWorkspace();
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    const runtimes: Fake[] = [];
    const session = createNodeSession({
      project,
      saved: { kind: "saved", record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } } },
      storage: workspace,
      embedId: "oauth/demo",
      boot: async ({ files }) => {
        const fake = fakeRuntime(files, 0);
        runtimes.push(fake);
        return fake.runtime;
      },
    });
    await settle(session);
    runtimes[0]?.change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((saved) => saved.files)).toStrictEqual([{ "index.js": "c" }]);
  });

  it("保存しないファイルだけを持つレコードは、空の作業ディレクトリで起動し、空のレコードを書き直す", async () => {
    const record = { ...savedRecord, files: { ".env": "x" } };
    const { session, booted, saves, latest } = setup({ kind: "saved", record });
    await settle(session);
    expect({
      booted,
      saved: saves.map((saved) => saved.files),
      calls: latest().calls,
    }).toStrictEqual({
      booted: [{}],
      saved: [{}],
      calls: ["shell", "npm install --ignore-scripts (npm install)"],
    });
  });

  it("保存したレコードに保存しないパスが無いときは、起動のときに書き直さない", async () => {
    const { session, saves } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    expect(saves).toStrictEqual([]);
  });

  it("起動できないときは、理由を返す", async () => {
    const { workspace } = fakeWorkspace();
    const session = createNodeSession({
      project,
      saved: { kind: "empty" },
      storage: workspace,
      boot: async () => {
        throw new BootError("not-isolated");
      },
    });
    expect(await session.runtime.getSnapshot()).toStrictEqual({
      kind: "unavailable",
      reason: "not-isolated",
    });
  });

  it("起動できないときは bootFailed を立て、起動し直して起動できたら false に戻す", async () => {
    const { workspace } = fakeWorkspace();
    let attempts = 0;
    const session = createNodeSession({
      project,
      saved: { kind: "empty" },
      storage: workspace,
      boot: async ({ files }) => {
        attempts += 1;
        if (attempts === 1) throw new BootError("timeout");
        return fakeRuntime(files, 0).runtime;
      },
    });
    await session.runtime.getSnapshot();
    const failed = session.bootFailed.getSnapshot();
    await session.restart();
    await session.runtime.getSnapshot();
    expect([failed, session.bootFailed.getSnapshot()]).toStrictEqual([true, false]);
  });
});

describe("SQL のペインの入力欄の保存", () => {
  const withDatabase = { database: true };

  it("DB を使うプロジェクトでは、入力欄の SQL を替えると、待ってからファイルと SQL を 1 件で保存する", async () => {
    const { session, saves } = setup({ kind: "empty" }, withDatabase);
    await settle(session);
    session.setSqlQuery("select 2;");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 1);
    const before = saves.length;
    await vi.advanceTimersByTimeAsync(1);
    expect({ before, saves, hasSaved: session.hasSaved.getSnapshot() }).toStrictEqual({
      before: 0,
      saves: [{ files: project.files, version: "v1", savedAt: 9, sql: "select 2;" }],
      hasSaved: true,
    });
  });

  it("ファイルも SQL も前に保存したものと同じときは、保存しない", async () => {
    const { session, saves, latest } = setup({ kind: "empty" }, withDatabase);
    await settle(session);
    session.setSqlQuery("select 2;");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.length).toBe(1);
  });

  it("DB を使わないプロジェクトでは、レコードに SQL を入れない", async () => {
    const { session, saves, visitor, latest } = setup();
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((saved) => "sql" in saved)).toStrictEqual([false]);
  });

  it.each([
    ["SQL を持つ", { ...savedRecord, sql: "select 3;" }, "select 3;"],
    [
      "ちょうど 1 MB の SQL を持つ",
      { ...savedRecord, sql: "x".repeat(1_048_576) },
      "x".repeat(1_048_576),
    ],
    ["SQL を持たない", savedRecord, SQL_PANE_QUERY],
    ["文字列でない SQL を持つ", { ...savedRecord, sql: 1 }, SQL_PANE_QUERY],
    ["1 MB を超える SQL を持つ", { ...savedRecord, sql: "x".repeat(1_048_577) }, SQL_PANE_QUERY],
    [
      "文字数は 1 MB より少ないが、UTF-8 で 1 MB を超える SQL を持つ",
      { ...savedRecord, sql: "あ".repeat(349_526) },
      SQL_PANE_QUERY,
    ],
  ])(
    "保存したレコードが %s ときは、保存したファイルで起動し、入力欄を使える SQL か最初の SQL で始め、書き直さない",
    async (_, record, query) => {
      const { session, booted, saves } = setup({ kind: "saved", record }, withDatabase);
      await settle(session);
      expect({ booted, query: session.sqlQuery.getSnapshot(), saves }).toStrictEqual({
        booted: [savedRecord.files],
        query,
        saves: [],
      });
    },
  );

  it.each([
    ["SQL を持つ", { ...savedRecord, sql: "select 3;" }],
    ["SQL を持たない", savedRecord],
  ])(
    "保存したレコードが %s ときは、同じ中身のファイルの通知だけでは保存しない",
    async (_, record) => {
      const { session, saves, latest } = setup({ kind: "saved", record }, withDatabase);
      await settle(session);
      latest().change("index.js");
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
      expect(saves).toStrictEqual([]);
    },
  );

  it("保存したレコードがあるときも、ファイルを変えずに SQL だけを替えると、1 件保存する", async () => {
    const { session, saves } = setup(
      { kind: "saved", record: { ...savedRecord, sql: "select 3;" } },
      withDatabase,
    );
    await settle(session);
    session.setSqlQuery("select 5;");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([
      { files: savedRecord.files, version: "v1", savedAt: 9, sql: "select 5;" },
    ]);
  });

  it("起動し直している間に替えた SQL も、起動した後に保存する", async () => {
    const { session, saves, runtimes } = setup(
      { kind: "saved", record: savedRecord },
      withDatabase,
    );
    await settle(session);
    let release: () => void = () => undefined;
    vi.mocked(present(runtimes[0]).runtime.dispose).mockReturnValueOnce(
      new Promise<void>((resolve) => (release = resolve)),
    );
    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(0);
    session.setSqlQuery("select 6;");
    release();
    await restarting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((saved) => saved.sql)).toStrictEqual(["select 6;"]);
  });

  it("作業ディレクトリが保存の上限を超えている間は、SQL も保存しない", async () => {
    const { session, saves, latest } = setup({ kind: "empty" }, withDatabase);
    await settle(session);
    latest().readAll.mockRejectedValueOnce(new ReadLimitError());
    session.setSqlQuery("select 2;");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({ saves, overLimit: session.overLimit.getSnapshot() }).toStrictEqual({
      saves: [],
      overLimit: true,
    });
  });

  it("起動し直すときは入力欄の SQL を残し、初期の状態に戻すと最初の SQL に戻す", async () => {
    const { session } = setup(
      { kind: "saved", record: { ...savedRecord, sql: "select 3;" } },
      withDatabase,
    );
    await settle(session);
    session.setSqlQuery("select 4;");
    await session.restart();
    const afterRestart = session.sqlQuery.getSnapshot();
    const resetsAfterRestart = session.sqlResets.getSnapshot();
    await session.reset();
    expect([
      afterRestart,
      session.sqlQuery.getSnapshot(),
      resetsAfterRestart,
      session.sqlResets.getSnapshot(),
    ]).toStrictEqual(["select 4;", SQL_PANE_QUERY, 0, 1]);
  });

  it("初期の状態に戻すときは、DB の中身を作り直してから、保存したレコードを消す", async () => {
    const { session, workspace, databases } = setup({ kind: "empty" }, withDatabase);
    await settle(session);
    await session.reset();
    const clearDatabase = databases.clears[0];
    expect({
      databaseCleared: clearDatabase?.mock.calls.length,
      order:
        (clearDatabase?.mock.invocationCallOrder[0] ?? 0) <
        (workspace.clear.mock.invocationCallOrder[0] ?? 0),
    }).toStrictEqual({ databaseCleared: 1, order: true });
  });

  it("DB を消せないときは、失敗し、起動し直さずにファイルの保存を続ける", async () => {
    const { session, databases, saves, boot, latest } = setup(
      { kind: "saved", record: savedRecord },
      withDatabase,
    );
    await settle(session);
    databases.clears[0]?.mockRejectedValueOnce(new Error("DB を消せない"));
    const error = await session.reset().catch((reason: Error) => reason.message);
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      error,
      boots: boot.mock.calls.length,
      lastSaved: saves.at(-1)?.files["index.js"],
    }).toStrictEqual({ error: "DB を消せない", boots: 1, lastSaved: "c" });
  });

  it("初期の状態に戻せなかったときは、入力欄の SQL を残す", async () => {
    const { session, workspace } = setup({ kind: "saved", record: savedRecord }, withDatabase);
    await settle(session);
    session.setSqlQuery("select 4;");
    vi.mocked(workspace.clear).mockRejectedValueOnce(new Error("消せない"));
    const error = await session.reset().catch((cause: Error) => cause.message);
    expect({ error, query: session.sqlQuery.getSnapshot() }).toStrictEqual({
      error: "消せない",
      query: "select 4;",
    });
  });

  it("同じ SQL を渡したときは、操作とみなさず、保存を予約しない", async () => {
    const { session, saves, latest } = setup({ kind: "empty" }, withDatabase);
    await settle(session);
    session.setSqlQuery(SQL_PANE_QUERY);
    latest().change("package-lock.json", "{}");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });
});

describe("保存", () => {
  it("保存のための読み込みが上限までに終わらないときは、次の変更で保存する", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS + READ_TIMEOUT_MS);
    latest().change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "d" }]);
  });

  it("訪問者が操作する前の変更は、保存しない", async () => {
    const { session, saves, latest } = setup();
    await settle(session);
    latest().change("package-lock.json", "{}");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });

  it("訪問者がファイルに書いた後の変更は、待つ間の通知をまとめて 1 回保存する", async () => {
    const { session, saves, visitor, latest } = setup();
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    latest().change("package-lock.json", "{}");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([
      {
        files: { "index.js": "c", "package.json": "{}", "package-lock.json": "{}" },
        version: "v1",
        savedAt: 9,
      },
    ]);
  });

  it("通知が続いても、最初の通知から上限の時間のうちに保存する", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    for (let i = 0; i < SAVE_MAX_DELAY_MS / (SAVE_DELAY_MS / 2); i++) {
      latest().change("index.js", String(i));
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS / 2);
    }
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "7" }]);
  });

  it("読み込みの途中に保存の時が来たときは、読み終えてから 1 回だけ読み直す", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const fake = latest();
    let release: () => void = () => undefined;
    fake.readAll.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (release = resolve));
      return [{ path: "index.js", kind: "file", size: 1, text: "old" }];
    });
    fake.change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fake.change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect({
      saves: saves.map((record) => record.files),
      reads: fake.readAll.mock.calls.length,
    }).toStrictEqual({
      saves: [{ "index.js": "old" }, { "index.js": "d" }],
      reads: 2,
    });
  });

  it("ログの端末への入力の後の変更も保存する", async () => {
    const { session, saves, terminal, latest } = setup();
    await settle(session);
    (await terminal()).write("touch a\r");
    latest().change("a", "");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((record) => Object.keys(record.files))).toStrictEqual([
      ["index.js", "package.json", "a"],
    ]);
  });

  it("node_modules の下だけの通知では、保存しない", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().change("node_modules/ms/index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });

  it("前に保存した中身と同じときは、保存しない", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().contents.clear();
    latest().change("index.js", "b");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });

  it("保存してあったバージョンを、次の保存に引き継ぐ", async () => {
    const { session, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, version: "v0" },
    });
    await settle(session);
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((record) => record.version)).toStrictEqual(["v0"]);
  });

  it("保存が失敗した後は、同じ中身でも次の変更で書き直す", async () => {
    const { session, workspace, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    workspace.save.mockRejectedValueOnce(new Error("QuotaExceededError"));
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "c" }]);
  });

  it("IndexedDB を読めないときは、保存しても hasSaved を true にしない", async () => {
    const { session, visitor, latest } = setup({ kind: "unavailable" });
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(session.hasSaved.getSnapshot()).toBe(false);
  });

  it("保存すると、hasSaved を true にする", async () => {
    const { session, visitor, latest } = setup();
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(session.hasSaved.getSnapshot()).toBe(true);
  });
});

describe("保存しないファイル", () => {
  /** 保存しないファイルを、作業ディレクトリに置く。 */
  const putUnsaved = (fake: Fake) => {
    fake.contents.set(".env", "TOKEN=x");
    fake.contents.set("dist/a.js", "d");
    fake.contents.set(".git/HEAD", "ref");
    fake.contents.set("link.txt", "outside");
    fake.links.add("link.txt");
  };

  it("`.env`、`dist/`、`.git`、リンクは保存しない。起動し直した後の作業ディレクトリには、リンクのほかを残す", async () => {
    const { session, saves, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    putUnsaved(latest());
    latest().contents.set("index.js", "c");
    await session.restart();
    expect({ saved: saves.at(-1)?.files, booted: booted.at(-1) }).toStrictEqual({
      saved: { "index.js": "c" },
      booted: {
        "index.js": "c",
        ".env": "TOKEN=x",
        "dist/a.js": "d",
        ".git/HEAD": "ref",
      },
    });
  });

  it("保存しないパスだけの変更の通知では、作業ディレクトリを読まない", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const fake = latest();
    fake.change(".env", "TOKEN=x");
    fake.change("dist/a.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(fake.readAll).not.toHaveBeenCalled();
  });

  /** 作業ディレクトリのファイルを、保存の上限を超える数にする。 */
  const fillOverLimit = (fake: Fake) => {
    for (let i = 0; i < SAVE_LIMIT.files; i++) fake.contents.set(`f/${i}.txt`, "");
  };

  it("上限を超えたら、保存せずに前のレコードを残し、overLimit を立てる", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    fillOverLimit(latest());
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({ saves: saves.length, overLimit: session.overLimit.getSnapshot() }).toStrictEqual({
      saves: 0,
      overLimit: true,
    });
  });

  it("上限を超えた後に下回ったら、保存して overLimit を戻す", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const fake = latest();
    fillOverLimit(fake);
    fake.change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    for (let i = 0; i < SAVE_LIMIT.files; i++) fake.contents.delete(`f/${i}.txt`);
    fake.change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      saves: saves.map((record) => record.files),
      overLimit: session.overLimit.getSnapshot(),
    }).toStrictEqual({ saves: [{ "index.js": "d" }], overLimit: false });
  });

  it("書き直しが失敗した後に上限を超えても、除いた後のレコードを書く", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    fillOverLimit(latest());
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      saves: saves.map((record) => record.files),
      overLimit: session.overLimit.getSnapshot(),
    }).toStrictEqual({ saves: [{ "index.js": "b" }], overLimit: true });
  });

  it("書き直しが失敗した後に、保存のための読み込みが失敗しても、除いた後のレコードを書く", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    latest().readAll.mockRejectedValueOnce(new Error("ELOOP"));
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "b" }]);
  });

  it("書き直しが失敗した後に、起動し直す前の読み込みが失敗しても、除いた後のレコードを書く", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    latest().readAll.mockRejectedValueOnce(new Error("ELOOP"));
    await session.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "b" }]);
  });

  it("書き直しが失敗した後に、初期の状態に戻す途中で保存のための読み込みが失敗しても、除いた後のレコードを書かない", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    let failRead: (error: Error) => void = () => undefined;
    latest().readAll.mockImplementationOnce(() => new Promise((_, reject) => (failRead = reject)));
    let finishClear: () => void = () => undefined;
    workspace.clear.mockImplementationOnce(
      () => new Promise<undefined>((resolve) => (finishClear = () => resolve(undefined))),
    );
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const reset = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    failRead(new Error("ELOOP"));
    await vi.advanceTimersByTimeAsync(0);
    finishClear();
    await reset;
    await vi.advanceTimersByTimeAsync(0);
    expect({ saves: saves.length, hasSaved: session.hasSaved.getSnapshot() }).toStrictEqual({
      saves: 0,
      hasSaved: false,
    });
  });

  it("書き直しが失敗した後に新しい保存がキューにあれば、保存しないパスだけの通知が来ても、除いた後のレコードを書かない", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    let finish: () => void = () => undefined;
    workspace.save.mockImplementationOnce(async (record) => {
      await new Promise<void>((resolve) => (finish = resolve));
      saves.push(record);
    });
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    latest().change("node_modules/ms/index.js", "x");
    await vi.advanceTimersByTimeAsync(0);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "c" }]);
  });

  it("書き直しが失敗した後に、保存しないパスだけの通知が来ても、除いた後のレコードを書く", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    latest().change("node_modules/ms/index.js", "x");
    await vi.advanceTimersByTimeAsync(0);
    expect({
      saves: saves.map((record) => record.files),
      reads: latest().readAll.mock.calls.length,
    }).toStrictEqual({ saves: [{ "index.js": "b" }], reads: 0 });
  });

  it("書き直しを書いている間は、保存しないパスだけの通知が来ても、書き直しを重ねない", async () => {
    const { session, workspace, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    let finish: () => void = () => undefined;
    workspace.save.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    latest().change("node_modules/ms/index.js", "x");
    await vi.advanceTimersByTimeAsync(0);
    latest().change("node_modules/ms/index.js", "y");
    latest().change("dist/a.js", "z");
    await vi.advanceTimersByTimeAsync(0);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(workspace.save.mock.calls.length).toBe(2);
  });

  it("訪問者の変更の保存が失敗した後に、書き直しが通っても、保存の失敗の案内を消さない", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    latest().change("node_modules/ms/index.js", "x");
    await vi.advanceTimersByTimeAsync(0);
    expect({
      saves: saves.map((record) => record.files),
      failed: session.saveFailed.getSnapshot(),
    }).toStrictEqual({ saves: [{ "index.js": "b" }], failed: true });
  });

  it("書き直しを書いている間に訪問者の保存が待ちに入っても、書き直しが通ったときに、訪問者の保存の失敗の案内を消さない", async () => {
    const { session, workspace, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    let finishRewrite: () => void = () => undefined;
    workspace.save.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishRewrite = resolve)),
    );
    workspace.save.mockImplementationOnce(() => new Promise<void>(() => undefined));
    latest().change("node_modules/ms/index.js", "x");
    await vi.advanceTimersByTimeAsync(0);
    latest().change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    finishRewrite();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.saveFailed.getSnapshot()).toBe(true);
  });

  it("書き直しの失敗だけで出た保存の失敗の案内は、書き直しが通ると消す", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    const before = session.saveFailed.getSnapshot();
    latest().change("node_modules/ms/index.js", "x");
    await vi.advanceTimersByTimeAsync(0);
    expect({
      before,
      saves: saves.map((record) => record.files),
      failed: session.saveFailed.getSnapshot(),
    }).toStrictEqual({ before: true, saves: [{ "index.js": "b" }], failed: false });
  });

  it("起動に失敗した実行環境を起動し直すときも、書き直しが失敗していれば、除いた後のレコードを書く", async () => {
    const { workspace, saves } = fakeWorkspace();
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    const boot = vi.fn(async ({ files }: BootOptions) => fakeRuntime(files, 0).runtime);
    boot.mockRejectedValueOnce(new Error("起動できない"));
    const session = createNodeSession({
      project,
      saved: { kind: "saved", record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } } },
      storage: workspace,
      embedId: "oauth/demo",
      boot,
    });
    await settle(session);
    await session.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "b" }]);
  });

  it("書き直しが失敗した後の保存が終わる前に上限を超えても、古いレコードで置き換えない", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    let finish: () => void = () => undefined;
    workspace.save.mockImplementationOnce(async (record) => {
      await new Promise<void>((resolve) => (finish = resolve));
      saves.push(record);
    });
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fillOverLimit(latest());
    latest().change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "c" }]);
  });

  it("書き直しが終わる前に新しい保存が待ちに入り、書き直しが失敗した後に上限を超えても、古いレコードで置き換えない", async () => {
    const { workspace, saves } = fakeWorkspace();
    let fail: (error: Error) => void = () => undefined;
    let finish: () => void = () => undefined;
    workspace.save
      .mockImplementationOnce(() => new Promise<void>((_, reject) => (fail = reject)))
      .mockImplementationOnce(async (record) => {
        await new Promise<void>((resolve) => (finish = resolve));
        saves.push(record);
      });
    const runtimes: Fake[] = [];
    const session = createNodeSession({
      project,
      saved: { kind: "saved", record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } } },
      storage: workspace,
      embedId: "oauth/demo",
      boot: async ({ files }) => {
        const fake = fakeRuntime(files, 0);
        runtimes.push(fake);
        return fake.runtime;
      },
    });
    await settle(session);
    const fake = runtimes[0];
    if (!fake) throw new Error("起動していない");
    fake.change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fail(new Error("容量の超過"));
    await vi.advanceTimersByTimeAsync(0);
    fillOverLimit(fake);
    fake.change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "c" }]);
  });

  it("保存が終わる前に同じ中身の保存が待ちに入り、前の保存が失敗した後に上限を超えても、古いレコードで置き換えない", async () => {
    const { workspace, saves } = fakeWorkspace();
    let fail: (error: Error) => void = () => undefined;
    let finish: () => void = () => undefined;
    workspace.save
      .mockRejectedValueOnce(new Error("容量の超過"))
      .mockImplementationOnce(() => new Promise<void>((_, reject) => (fail = reject)))
      .mockImplementationOnce(async (record) => {
        await new Promise<void>((resolve) => (finish = resolve));
        saves.push(record);
      });
    const runtimes: Fake[] = [];
    const session = createNodeSession({
      project,
      saved: { kind: "saved", record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } } },
      storage: workspace,
      embedId: "oauth/demo",
      boot: async ({ files }) => {
        const fake = fakeRuntime(files, 0);
        runtimes.push(fake);
        return fake.runtime;
      },
    });
    await settle(session);
    const fake = runtimes[0];
    if (!fake) throw new Error("起動していない");
    fake.change("index.js", "a");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fake.change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fake.change("index.js", "a");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fail(new Error("容量の超過"));
    await vi.advanceTimersByTimeAsync(0);
    fillOverLimit(fake);
    fake.change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "a" }]);
  });

  it("書き直しの後の保存が成功すれば、次の保存が失敗した後に上限を超えても書き直さない", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    latest().change("index.js", "d");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fillOverLimit(latest());
    latest().change("index.js", "e");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "c" }]);
  });

  it("書き直しが通った後は、上限を超えても書き直さない", async () => {
    const { session, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    await settle(session);
    fillOverLimit(latest());
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "b" }]);
  });

  it("書き直しが失敗した後に初期の状態に戻すと、上限を超えても書き直さない", async () => {
    const { session, workspace, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { "index.js": "b", ".env": "x" } },
    });
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    await settle(session);
    await session.reset();
    await settle(session);
    // 戻した後は操作するまで保存しないので、実行のボタンで操作した扱いにする
    await session.run();
    fillOverLimit(latest());
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });

  it("初期の状態に戻すと、overLimit を戻す", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    fillOverLimit(latest());
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    await session.reset();
    expect(session.overLimit.getSnapshot()).toBe(false);
  });

  it("保存のための読み込みには上限を渡し、起動し直すときの読み込みには渡さない", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const fake = latest();
    fake.change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    await session.restart();
    expect(fake.readAll.mock.calls.map(([options]) => options?.limit)).toStrictEqual([
      SAVE_LIMIT,
      undefined,
    ]);
  });

  it("初期の状態に戻した後に、前の実行環境の保存の読み込みが終わっても、overLimit を立てない", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const fake = latest();
    let fail: () => void = () => undefined;
    fake.readAll.mockImplementationOnce(
      () => new Promise((_, reject) => (fail = () => reject(new ReadLimitError()))),
    );
    fake.change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    await session.reset();
    fail();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.overLimit.getSnapshot()).toBe(false);
  });

  it("上限を超えたまま起動し直しても、保存しない", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    for (let i = 0; i < SAVE_LIMIT.files; i++) latest().contents.set(`f/${i}.txt`, "");
    await session.restart();
    expect({ saves: saves.length, overLimit: session.overLimit.getSnapshot() }).toStrictEqual({
      saves: 0,
      overLimit: true,
    });
  });
});

describe("restart", () => {
  it("訪問者が操作した後なら、起動し直す前に読んだファイルを保存する", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().contents.set("index.js", "c");
    await session.restart();
    expect(saves.map((record) => record.files)).toStrictEqual([{ "index.js": "c" }]);
  });

  it("作業ディレクトリのファイルを読み、古い実行環境を破棄し、そのファイルで起動し直し、起動のコマンドは実行しない", async () => {
    const { session, booted, runtimes, latest } = setup();
    await settle(session);
    latest().contents.set("new.js", "n");
    await session.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect({
      booted: booted.at(-1),
      disposed: runtimes[0]?.calls.at(-1),
      calls: latest().calls,
    }).toStrictEqual({
      booted: { "index.js": "a", "package.json": "{}", "new.js": "n" },
      disposed: "dispose",
      calls: ["shell", "npm install --ignore-scripts (npm install)"],
    });
  });

  it("作業ディレクトリを上限までに読めず、保存のために読んだ結果も無いときは、前に起動したときのファイルで起動し直す", async () => {
    const { session, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarted;
    expect({
      booted: booted.at(-1),
      readFailed: session.restartWarning.getSnapshot(),
    }).toStrictEqual({ booted: savedRecord.files, readFailed: "read-failed" });
  });

  it("作業ディレクトリの読み込みが失敗したときは、前に起動したときのファイルで起動し直し、read-failed の案内を出す", async () => {
    const { session, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().readAll.mockRejectedValueOnce(new Error("EIO"));
    await session.restart();
    expect({
      booted: booted.at(-1),
      readFailed: session.restartWarning.getSnapshot(),
    }).toStrictEqual({ booted: savedRecord.files, readFailed: "read-failed" });
  });

  it("続けて読めなかったときは、案内を消してから、もう 1 度 read-failed の案内を出す", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const values: unknown[] = [];
    session.restartWarning.subscribe(() => values.push(session.restartWarning.getSnapshot()));
    for (let i = 0; i < 2; i++) {
      latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
      const restarted = session.restart();
      await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
      await restarted;
    }
    expect(values).toStrictEqual(["read-failed", undefined, "read-failed"]);
  });

  it("作業ディレクトリを読めて起動し直すと、read-failed の案内を消す", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarted;
    await session.restart();
    expect(session.restartWarning.getSnapshot()).toBeUndefined();
  });

  it("初期の状態に戻すと、read-failed の案内を消す", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarted;
    await session.reset();
    expect(session.restartWarning.getSnapshot()).toBeUndefined();
  });

  it("作業ディレクトリを読めずに起動し直した後の保存は、保存したファイルを初期ファイルで上書きしない", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarted;
    latest().change("package-lock.json", "{}");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.at(-1)?.files).toStrictEqual({ "index.js": "b", "package-lock.json": "{}" });
  });

  it("訪問者が操作する前なら、起動し直しても保存しない", async () => {
    const { session, saves, latest } = setup();
    await settle(session);
    latest().contents.set("index.js", "c");
    await session.restart();
    expect(saves).toStrictEqual([]);
  });

  it("作業ディレクトリを上限までに読めないときは、保存のために最後に読んだファイルで起動し直す", async () => {
    const { session, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarted;
    expect({
      booted: booted.at(-1),
      readFailed: session.restartWarning.getSnapshot(),
    }).toStrictEqual({ booted: { "index.js": "c" }, readFailed: "read-failed" });
  });

  it("起動に失敗した実行環境を起動し直すときは、作業ディレクトリを読まず、案内を変えない", async () => {
    const { session, boot, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    boot.mockRejectedValueOnce(new Error("起動できない"));
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarted;
    await session.restart();
    expect({
      booted: booted.at(-1),
      readFailed: session.restartWarning.getSnapshot(),
    }).toStrictEqual({ booted: savedRecord.files, readFailed: "read-failed" });
  });

  it("起動し直している間に重ねて呼んでも、1 回だけ起動し直す", async () => {
    const { session, boot } = setup();
    await settle(session);
    await Promise.all([session.restart(), session.restart()]);
    expect(boot.mock.calls.length).toBe(2);
  });

  it("起動し直すと、commandFailed を false に戻す", async () => {
    const { session, latest } = setup();
    await settle(session);
    vi.mocked(latest().runtime.processes.start).mockRejectedValueOnce(new Error("起動できない"));
    await session.run().catch(() => undefined);
    await session.restart();
    expect(session.commandFailed.getSnapshot()).toBe(false);
  });

  it("起動し直している間は busy を true にし、終わると false に戻す", async () => {
    const { session } = setup();
    await settle(session);
    const seen: boolean[] = [];
    session.busy.subscribe(() => seen.push(session.busy.getSnapshot()));
    await session.restart();
    expect(seen).toStrictEqual([true, false]);
  });

  it("破棄している間に前の保存の読み込みが終わっても、次に読めないときは起動し直す前に読んだファイルで起動する", async () => {
    const { session, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const fake = latest();
    const held = await holdSaveReadAndDispose(fake, { "index.js": "old" });
    fake.contents.set("index.js", "c");
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(0);
    held.finishRead();
    await vi.advanceTimersByTimeAsync(0);
    held.release();
    await restarted;
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    const again = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await again;
    expect(booted.at(-1)).toStrictEqual({ "index.js": "c" });
  });
});

describe("やり直しに成功した回数", () => {
  it("起動し直しと初期の状態に戻す操作が成功するたびに増え、重ねて呼んだ分は数えない", async () => {
    const { session } = setup();
    await settle(session);
    await Promise.all([session.restart(), session.restart()]);
    const restarted = session.recoveries.getSnapshot();
    await Promise.all([session.reset(), session.reset()]);
    expect([restarted, session.recoveries.getSnapshot()]).toStrictEqual([1, 2]);
  });

  it("起動し直せなかったときは増えない", async () => {
    const { session, boot } = setup();
    await settle(session);
    boot.mockRejectedValueOnce(new Error("起動できない"));
    await session.restart();
    expect(session.recoveries.getSnapshot()).toBe(0);
  });

  it("初期の状態に戻せなかったときは増えない", async () => {
    const { session, workspace } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    vi.mocked(workspace.clear).mockRejectedValueOnce(new Error("消せない"));
    await session.reset().catch(() => undefined);
    expect(session.recoveries.getSnapshot()).toBe(0);
  });
});

describe("reset", () => {
  it("保存したファイルを消し、初期ファイルで起動し直して、起動のコマンドも実行する", async () => {
    const { session, workspace, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    await session.reset();
    await vi.advanceTimersByTimeAsync(0);
    expect({
      cleared: workspace.clear.mock.calls.length,
      booted: booted.at(-1),
      calls: latest().calls,
      hasSaved: session.hasSaved.getSnapshot(),
    }).toStrictEqual({
      cleared: 1,
      booted: project.files,
      calls: [
        "shell",
        "npm install --ignore-scripts (npm install)",
        "node auth.js (認可サーバー)",
        "node client.js (クライアント)",
      ],
      hasSaved: false,
    });
  });

  it("戻した後は、訪問者が操作するまで、変更を保存しない", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    await session.reset();
    latest().change("package-lock.json", "{}");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });

  it("戻す前に予約した保存は、消した後に書かない", async () => {
    const { session, saves, runtimes } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    runtimes[0]?.change("index.js", "c");
    await session.reset();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });

  it("保存したファイルを消せないときは、失敗し、起動し直さずに保存を続ける", async () => {
    const { session, workspace, saves, boot, latest } = setup({
      kind: "saved",
      record: savedRecord,
    });
    await settle(session);
    workspace.clear.mockRejectedValueOnce(new Error("消せない"));
    const error = await session.reset().catch((reason: Error) => reason.message);
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      error,
      boots: boot.mock.calls.length,
      saves: saves.map((record) => record.files),
    }).toStrictEqual({
      error: "消せない",
      boots: 1,
      saves: [{ "index.js": "b" }, { "index.js": "c" }],
    });
  });

  it("保存したファイルを消せないときは、commandFailed を戻さない", async () => {
    const { session, workspace, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    vi.mocked(latest().runtime.processes.start).mockRejectedValueOnce(new Error("起動できない"));
    await session.run().catch(() => undefined);
    workspace.clear.mockRejectedValueOnce(new Error("消せない"));
    await session.reset().catch(() => undefined);
    expect(session.commandFailed.getSnapshot()).toBe(true);
  });

  it("訪問者が操作する前に消せなかったときは、作業ディレクトリを読み直さない", async () => {
    const { session, workspace, latest } = setup();
    await settle(session);
    workspace.clear.mockRejectedValueOnce(new Error("消せない"));
    await session.reset().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(latest().readAll.mock.calls.length).toBe(0);
  });

  it("消せなかったときの読み込みが終わらなくても、失敗を返して busy を false に戻す", async () => {
    const { session, workspace, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    workspace.clear.mockRejectedValueOnce(new Error("消せない"));
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    await session.reset().catch(() => undefined);
    expect(session.busy.getSnapshot()).toBe(false);
  });

  it("戻した後の保存には、プロジェクトのバージョンを付ける", async () => {
    const { session, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, version: "v0" },
    });
    await settle(session);
    await session.reset();
    await session.run();
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.at(-1)?.version).toBe("v1");
  });

  it("戻した後は、消す前に保存した中身と同じでも保存する", async () => {
    const { session, saves, latest } = setup({
      kind: "saved",
      record: { ...savedRecord, files: { ...project.files } },
    });
    await settle(session);
    await session.reset();
    await session.run();
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      saves: saves.map((record) => record.files),
      hasSaved: session.hasSaved.getSnapshot(),
    }).toStrictEqual({ saves: [project.files], hasSaved: true });
  });

  it("訪問者の変更の保存が失敗した後に戻すと、saveFailed を false にする", async () => {
    const { session, workspace, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    workspace.save.mockRejectedValueOnce(new Error("容量の超過"));
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const before = session.saveFailed.getSnapshot();
    await session.reset();
    expect({ before, after: session.saveFailed.getSnapshot() }).toStrictEqual({
      before: true,
      after: false,
    });
  });

  it("戻すと、versionChanged を false にする", async () => {
    const { session } = setup({ kind: "saved", record: { ...savedRecord, version: "v0" } });
    await settle(session);
    await session.reset();
    expect(session.versionChanged.getSnapshot()).toBe(false);
  });

  it("戻している間に、前の実行環境へ入力しても、戻した後の変更を保存しない", async () => {
    const { session, saves, visitor, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const old = await visitor();
    const resetting = session.reset();
    void old.files.write("index.js", "x");
    await resetting;
    latest().change("package-lock.json", "{}");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves).toStrictEqual([]);
  });

  it("破棄している間に前の保存の読み込みが終わっても、戻した後に読めないときは初期ファイルで起動する", async () => {
    const { session, booted, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    const held = await holdSaveReadAndDispose(latest(), { "index.js": "old" });
    const resetting = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    held.finishRead();
    await vi.advanceTimersByTimeAsync(0);
    held.release();
    await resetting;
    latest().readAll.mockReturnValueOnce(new Promise(() => undefined));
    const restarted = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarted;
    expect(booted.at(-1)).toStrictEqual(project.files);
  });
});

describe("run", () => {
  it("初めて開いた後の npm install の途中に押しても、動いている起動のコマンドは 1 組だけである", async () => {
    let installed: (code: number) => void = () => undefined;
    const { session, latest } = setup(
      { kind: "empty" },
      { installExit: new Promise<number>((resolve) => (installed = resolve)) },
    );
    await settle(session);
    const running = session.run();
    installed(0);
    await running;
    const commands = latest().handles.slice(2);
    expect(commands.map((handle) => handle.killed)).toStrictEqual([true, true, false, false]);
  });

  it("自動の実行で起動のコマンドを起動できないときは、commandFailed を true にする", async () => {
    let installed: (code: number) => void = () => undefined;
    const { session, latest } = setup(
      { kind: "empty" },
      { installExit: new Promise<number>((resolve) => (installed = resolve)) },
    );
    await settle(session);
    vi.mocked(latest().runtime.processes.start).mockRejectedValue(new Error("起動できない"));
    installed(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(session.commandFailed.getSnapshot()).toBe(true);
  });

  it("起動の途中に押したときは、起動を待ってから実行する", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await session.run();
    expect(latest().calls.slice(2)).toStrictEqual([
      "node auth.js (認可サーバー)",
      "node client.js (クライアント)",
    ]);
  });

  it("押した後の変更は、保存する", async () => {
    const { session, saves, latest } = setup();
    await settle(session);
    await session.run();
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(saves.length).toBe(1);
  });

  it("前の起動のコマンドを止めてから、起動のコマンドを実行する", async () => {
    const { session, latest } = setup();
    await settle(session);
    const before = latest().handles.slice(2);
    await session.run();
    expect({
      killed: before.map((handle) => handle.killed),
      calls: latest().calls.slice(4),
    }).toStrictEqual({
      killed: [true, true],
      calls: ["node auth.js (認可サーバー)", "node client.js (クライアント)"],
    });
  });

  it("自動の npm install が失敗したときは、押しても起動のコマンドを実行しない", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord }, { installExit: 1 });
    await settle(session);
    await session.run();
    expect(latest().calls).toStrictEqual(["shell", "npm install --ignore-scripts (npm install)"]);
  });

  it("保存したファイルがあるときも、押すと起動のコマンドを実行する", async () => {
    const { session, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    await session.run();
    expect(latest().calls.slice(2)).toStrictEqual([
      "node auth.js (認可サーバー)",
      "node client.js (クライアント)",
    ]);
  });
});

describe("startup", () => {
  it("初めて開いたときは、npm install を待つ間は自動で実行する installing で、実行すると started になる", async () => {
    let installed: (code: number) => void = () => undefined;
    const { session } = setup(
      { kind: "empty" },
      { installExit: new Promise<number>((resolve) => (installed = resolve)) },
    );
    await settle(session);
    const before = session.startup.getSnapshot();
    installed(0);
    await vi.advanceTimersByTimeAsync(0);
    expect({ before, after: session.startup.getSnapshot() }).toStrictEqual({
      before: { kind: "installing", autoStart: true, booted: true },
      after: { kind: "started" },
    });
  });

  it("保存したファイルがあるときは、npm install が成功すると waiting-run になる", async () => {
    const { session } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    expect(session.startup.getSnapshot()).toStrictEqual({ kind: "waiting-run" });
  });

  it("npm install が失敗すると install-failed になり、起動し直すと installing に戻る", async () => {
    let installs = 0;
    const { session } = setup(
      { kind: "saved", record: savedRecord },
      {
        installExit: () => {
          installs += 1;
          return installs === 1 ? 1 : new Promise<number>(() => undefined);
        },
      },
    );
    await settle(session);
    const failed = session.startup.getSnapshot();
    await session.restart();
    expect({ failed, restarted: session.startup.getSnapshot() }).toStrictEqual({
      failed: { kind: "install-failed" },
      restarted: { kind: "installing", autoStart: false, booted: true },
    });
  });

  it("npm install がパッケージを取得できずに失敗すると、失敗の種類を持つ install-failed になる", async () => {
    let finish: (code: number) => void = () => undefined;
    const { session, latest } = setup(
      { kind: "saved", record: savedRecord },
      { installExit: new Promise<number>((resolve) => (finish = resolve)) },
    );
    await settle(session);
    latest().handles.at(-1)?.output.append("npm error code ECONNREFUSED\n");
    finish(1);
    await settle(session);
    expect(session.startup.getSnapshot()).toStrictEqual({
      kind: "install-failed",
      fetchFailure: "source",
    });
  });
});

/** package.json が {} の作業ディレクトリと、そのとおりに入った依存。 */
const INSTALLED = {
  "package-lock.json": JSON.stringify({ packages: { "": {} } }),
  "node_modules/.package-lock.json": JSON.stringify({ packages: {} }),
};

const COMMANDS = ["node auth.js (認可サーバー)", "node client.js (クライアント)"];
const INSTALL = "npm install --ignore-scripts (npm install)";

describe("自動の npm install の省略", () => {
  it("入っている依存が lock のとおりのときは、npm install を起動せずに起動のコマンドを実行する", async () => {
    const { session, latest } = setup({ kind: "empty" }, { workdir: () => INSTALLED });
    await settle(session);
    expect(latest().calls).toStrictEqual(["shell", ...COMMANDS]);
    expect(session.startup.getSnapshot()).toStrictEqual({ kind: "started", skipped: true });
  });

  it("省いた後も、実行のボタンで起動のコマンドを実行できる", async () => {
    const { session, latest } = setup(
      { kind: "saved", record: savedRecord },
      { workdir: () => ({ ...INSTALLED, "package.json": "{}" }) },
    );
    await settle(session);
    await session.run();
    expect(latest().calls).toStrictEqual(["shell", ...COMMANDS]);
  });

  it.each([
    [
      "lock が入っている依存と違う",
      {
        ...INSTALLED,
        "package-lock.json": JSON.stringify({ packages: { "": {}, "node_modules/a": {} } }),
      },
    ],
    ["lock が無い", { "node_modules/.package-lock.json": JSON.stringify({ packages: {} }) }],
    ["入っている依存の記録を読めない", { "package-lock.json": INSTALLED["package-lock.json"] }],
    ["lock が壊れている", { ...INSTALLED, "package-lock.json": "{" }],
  ])("%s ときは、npm install を実行する", async (_, files) => {
    const { session, latest } = setup({ kind: "empty" }, { workdir: () => files });
    await settle(session);
    expect(latest().calls).toStrictEqual(["shell", INSTALL, ...COMMANDS]);
  });

  it("版が変わった後の起動し直しでは、入っている依存を読み直して npm install を実行する", async () => {
    let boots = 0;
    const { session, runtimes } = setup(
      { kind: "empty" },
      {
        workdir: () => {
          boots += 1;
          if (boots === 1) return INSTALLED;
          const packages = { "node_modules/a": { version: "2.0.0" } };
          return { ...INSTALLED, "node_modules/.package-lock.json": JSON.stringify({ packages }) };
        },
      },
    );
    await settle(session);
    await session.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(runtimes.map(({ calls }) => calls)).toStrictEqual([
      ["shell", ...COMMANDS, "dispose"],
      ["shell", INSTALL],
    ]);
  });
});

describe("読み込み直しの知らせ", () => {
  it("読み込み直していないときは、知らせを出さない", async () => {
    const { session } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    expect(session.reloadNotice.getSnapshot()).toBeUndefined();
  });

  it.each([
    ["保存したファイルが残っていたとき", { kind: "saved", record: savedRecord }, "restored"],
    ["保存したファイルが何も残っていなかったとき", { kind: "empty" }, "missing"],
    ["IndexedDB を読めなかったとき", { kind: "unavailable" }, "missing"],
  ] as const)("読み込み直した後、%s は %s の本文にする", async (_, saved, expected) => {
    const { session } = setup(saved, { reloaded: true });
    await settle(session);
    expect(session.reloadNotice.getSnapshot()).toBe(expected);
  });

  it("「初期の状態に戻す」では、知らせを消さない", async () => {
    const { session } = setup({ kind: "saved", record: savedRecord }, { reloaded: true });
    await settle(session);
    await session.reset();
    expect(session.reloadNotice.getSnapshot()).toBe("restored");
  });

  it("「実行」を押すと、知らせを消す", async () => {
    const { session } = setup({ kind: "saved", record: savedRecord }, { reloaded: true });
    await settle(session);
    await session.run();
    expect(session.reloadNotice.getSnapshot()).toBeUndefined();
  });

  it("「実行環境を再起動」を押すと、知らせを消す", async () => {
    const { session } = setup({ kind: "saved", record: savedRecord }, { reloaded: true });
    await settle(session);
    await session.restart();
    expect(session.reloadNotice.getSnapshot()).toBeUndefined();
  });
});

describe("createNodeSessionOpener", () => {
  const opened = (embedId?: string) =>
    Promise.resolve<ProjectLoad<"node">>({ kind: "opened", project, embedId });

  it("保存のキーごとに読み込み直しを 1 度だけ見分け、結果を NodeSession に渡す", async () => {
    const create = vi.fn<(options: NodeSessionOptions) => NodeSession>(() => fakeNodeSession());
    const detectReload = vi.fn((key: string) => key === "node:c/e");
    const open = createNodeSessionOpener(
      (search) => opened(new URLSearchParams(search).get("project") ?? undefined),
      () => fakeWorkspace().workspace,
      create,
      detectReload,
    );
    await open("?project=c/e");
    await open("?project=c/e");
    await open("?project=d/f");
    expect({
      keys: detectReload.mock.calls.map(([key]) => key),
      reloaded: create.mock.calls.map(([options]) => options.reloaded),
    }).toStrictEqual({ keys: ["node:c/e", "node:d/f"], reloaded: [true, true, false] });
  });

  it.each([
    [
      "取得",
      () => {
        throw new Error("SecurityError");
      },
    ],
    [
      "書き込み",
      () =>
        fakeStorage({
          getItem: () => "1",
          setItem: () => {
            throw new Error("QuotaExceededError");
          },
        }),
    ],
  ] as const)(
    "sessionStorage の%sが失敗しても、知らせを出さずに起動し、端末の入力をシェルへ送る",
    async (_, storage) => {
      const runtimes: Fake[] = [];
      const boot = vi.fn(async ({ files }: BootOptions) => {
        const fake = fakeRuntime(files, 0);
        runtimes.push(fake);
        return fake.runtime;
      });
      const open = createNodeSessionOpener(
        () => opened("c/e"),
        () => fakeWorkspace().workspace,
        (options) =>
          createNodeSession({
            ...options,
            boot,
            createDatabase: fakeDatabases().createDatabase,
            bridge: fakeBridge().bridge,
          }),
        (key) =>
          watchReloadMark(key, {
            device: () => ({
              userAgent: "iPhone",
              maxTouchPoints: 5,
              vendor: "Apple Computer, Inc.",
            }),
            storage,
            events: new EventTarget(),
          }),
      );
      const load = await open("?project=c/e");
      if (load.kind !== "opened") throw new Error("開けていない");
      const { session } = load;
      await settle(session);
      const result = await session.runtime.getSnapshot();
      if (result.kind !== "running") throw new Error("起動していない");
      result.terminal.write("ls\r");
      expect(session.reloadNotice.getSnapshot()).toBeUndefined();
      expect(runtimes.at(-1)?.handles[0]?.write).toHaveBeenCalledWith("ls\r");
    },
  );

  it("sessionStorage を使えないときは、読み込み直しとせずに NodeSession を作る", async () => {
    const create = vi.fn<(options: NodeSessionOptions) => NodeSession>(() => fakeNodeSession());
    const open = createNodeSessionOpener(
      () => opened("c/e"),
      () => fakeWorkspace().workspace,
      create,
      (key) =>
        watchReloadMark(key, {
          device: () => ({
            userAgent: "iPhone",
            maxTouchPoints: 5,
            vendor: "Apple Computer, Inc.",
          }),
          storage: () => {
            throw new Error("SecurityError");
          },
          events: new EventTarget(),
        }),
    );
    expect((await open("?project=c/e")).kind).toBe("opened");
    expect(create.mock.calls[0]?.[0].reloaded).toBe(false);
  });

  it("埋め込みの ID の保存先を開き、同じ埋め込みの ID には同じ Promise を返す", async () => {
    const load = opened("c/e");
    const { workspace } = fakeWorkspace();
    const openWorkspace = vi.fn(() => workspace);
    const create = vi.fn<(options: NodeSessionOptions) => NodeSession>(() => fakeNodeSession());
    const open = createNodeSessionOpener(() => load, openWorkspace, create);
    const first = open("?project=c/e");
    expect({
      same: first === open("?project=c/e"),
      embedId: openWorkspace.mock.calls,
    }).toStrictEqual({ same: true, embedId: [["c/e"]] });
  });

  it("形に合わない埋め込みの ID では、保存先を開かない", async () => {
    const openWorkspace = vi.fn(() => fakeWorkspace().workspace);
    const open = createNodeSessionOpener(
      () => Promise.resolve({ kind: "failed", embedId: "../x", reason: "not-found" }),
      openWorkspace,
    );
    expect({ load: await open("?project=../x"), calls: openWorkspace.mock.calls }).toStrictEqual({
      load: { kind: "failed", embedId: "../x", reason: "not-found" },
      calls: [],
    });
  });

  it("読み込めなかったときは、読み込めなかった理由をそのまま返す", async () => {
    const failed = { kind: "failed", embedId: "a/b", reason: "unavailable" } as const;
    const open = createNodeSessionOpener(() => Promise.resolve(failed));
    expect(await open("?project=a/b")).toStrictEqual(failed);
  });

  it("保存したレコードを読んでから、NodeSession を作る", async () => {
    const { workspace } = fakeWorkspace();
    const saved = { kind: "saved", record: savedRecord } as const;
    const create = vi.fn<(options: NodeSessionOptions) => NodeSession>(() => fakeNodeSession());
    const open = createNodeSessionOpener(
      () => opened(undefined),
      () => ({ ...workspace, load: async () => saved }),
      create,
    );
    await open("");
    expect(create.mock.calls[0]?.[0].saved).toStrictEqual(saved);
  });

  it("プロジェクトの埋め込みの ID を NodeSession に渡す", async () => {
    const create = vi.fn<(options: NodeSessionOptions) => NodeSession>(() => fakeNodeSession());
    const open = createNodeSessionOpener(
      () => opened("c/e"),
      () => fakeWorkspace().workspace,
      create,
    );
    await open("?project=c/e");
    expect(create.mock.calls[0]?.[0].embedId).toBe("c/e");
  });

  it("sample の無い Node と node-http は既定の保存先を、react-vite は別の保存先を開き、そのレコードを NodeSession に渡す", async () => {
    const defaultSaved = { kind: "saved", record: savedRecord } as const;
    const reactSaved = {
      kind: "saved",
      record: { ...savedRecord, files: { "src/App.jsx": "r" } },
    } as const;
    const savedByScope = new Map<string | undefined, WorkspaceLoad<unknown>>([
      [undefined, defaultSaved],
      ["sample:react-vite", reactSaved],
    ]);
    const { workspace } = fakeWorkspace();
    const openWorkspace = vi.fn((scope: string | undefined) => ({
      ...workspace,
      load: async () => savedByScope.get(scope) ?? { kind: "empty" as const },
    }));
    const create = vi.fn<(options: NodeSessionOptions) => NodeSession>(() => fakeNodeSession());
    const sampleOf = (search: string) => {
      const id = new URLSearchParams(search).get("sample");
      return id === "react-vite"
        ? reactViteSample
        : id === "node-http"
          ? nodeHttpSample
          : undefined;
    };
    const open = createNodeSessionOpener(
      (search) => {
        const sample = sampleOf(search);
        return Promise.resolve<ProjectLoad<"node">>({
          kind: "opened",
          project,
          ...(sample && { sample }),
        });
      },
      openWorkspace,
      create,
    );
    await open("?runtimes=node");
    await open("?runtimes=node&sample=node-http");
    await open("?runtimes=node&sample=react-vite");
    expect({
      scopes: openWorkspace.mock.calls.map(([scope]) => scope),
      saved: create.mock.calls.map(([options]) => options.saved),
      samples: create.mock.calls.map(([options]) => options.sample?.id),
    }).toStrictEqual({
      scopes: [undefined, undefined, "sample:react-vite"],
      saved: [defaultSaved, defaultSaved, reactSaved],
      samples: [undefined, "node-http", "react-vite"],
    });
  });
});

describe("ログとターミナル", () => {
  const logText = (lines: readonly LogLine[]) =>
    lines.map((line) => `${line.kind}:${line.spans.map((span) => span.text).join("")}`);

  it("入力をシェルに送る", async () => {
    const { session, terminal, latest } = setup();
    await settle(session);
    (await terminal()).write("ls\r");
    expect(latest().handles[0]?.write).toHaveBeenCalledWith("ls\r");
  });

  it("起動のコマンドの出力はログにだけ、シェルの出力は入力する前からターミナルにだけ出す", async () => {
    const { session, terminal, log, latest } = setup();
    await settle(session);
    const [shell, , auth] = latest().handles;
    shell?.output.append("prompt> ");
    auth?.output.append("listening\r\n");
    expect({
      log: logText((await log()).getSnapshot()),
      terminal: (await terminal()).output.read(),
    }).toStrictEqual({
      log: [
        "command:npm install",
        "command:node auth.js",
        "command:node client.js",
        "output:listening",
      ],
      terminal: "prompt> ",
    });
  });

  it("入力した後のシェルのエコーは、ターミナルにだけ 1 度出す", async () => {
    const { session, terminal, log, latest } = setup();
    await settle(session);
    const [shell] = latest().handles;
    shell?.output.append("prompt> ");
    (await terminal()).write("ls\r");
    shell?.output.append("ls\r\n");
    expect({
      terminal: (await terminal()).output.read(),
      log: logText((await log()).getSnapshot()).filter((line) => /prompt|ls/.test(line)),
    }).toStrictEqual({ terminal: "prompt> ls\r\n", log: [] });
  });

  it("実行を押し直して終了を待ち切れないコマンドの、待った後の出力はログに出さない", async () => {
    const { session, log, latest } = setup();
    await settle(session);
    const auth = latest().handles[2];
    if (!auth) throw new Error("起動のコマンドが無い");
    vi.spyOn(auth, "kill").mockImplementation(() => undefined);
    void session.run();
    await vi.advanceTimersByTimeAsync(0);
    auth.output.append("before timeout\n");
    await vi.advanceTimersByTimeAsync(2_000);
    auth.output.append("after timeout\n");
    expect(
      logText((await log()).getSnapshot()).filter((line) => / timeout/.test(line)),
    ).toStrictEqual(["output:before timeout"]);
  });

  it("npm install が 0 でない終了コードで終わると、失敗の行をログに足す", async () => {
    const { session, log } = setup({ kind: "empty" }, { installExit: 1 });
    await settle(session);
    expect(logText((await log()).getSnapshot())).toStrictEqual([
      "command:npm install",
      "error:npm install が終了コード 1 で終わりました。",
    ]);
  });

  it("実行を押し直すと、前の出力を残して足し、止めた起動のコマンドの終了を失敗の行にしない", async () => {
    const { session, log } = setup();
    await settle(session);
    await session.run();
    await vi.advanceTimersByTimeAsync(0);
    const lines = (await log()).getSnapshot();
    expect({
      commands: logText(lines).filter((line) => line === "command:node auth.js").length,
      failed: lines.some((line) => line.kind === "error"),
    }).toStrictEqual({ commands: 2, failed: false });
  });

  it("実行環境を起動し直すと、ログとターミナルの前の出力を消す", async () => {
    const { session, terminal, log, latest } = setup();
    await settle(session);
    latest().handles[0]?.output.append("old\r\n");
    latest().handles[2]?.output.append("old\r\n");
    await session.restart();
    await settle(session);
    expect({
      terminal: (await terminal()).output.read().includes("old"),
      log: logText((await log()).getSnapshot()).includes("output:old"),
    }).toStrictEqual({ terminal: false, log: false });
  });

  it("訪問者が入力した後にシェルが終了すると、シェルを起動し直す", async () => {
    const { session, terminal, latest } = setup();
    await settle(session);
    (await terminal()).write("exit\r");
    latest().handles[0]?.kill();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.mocked(latest().runtime.processes.startShell).mock.calls.length).toBe(2);
  });

  it("起動し直すための破棄の間にシェルが終了しても、破棄した実行環境でシェルを起動しない", async () => {
    const { session, terminal, latest } = setup();
    await settle(session);
    (await terminal()).write("exit\r");
    const old = latest();
    vi.mocked(old.runtime.dispose).mockImplementationOnce(async () => {
      old.handles[0]?.kill();
      await Promise.resolve();
      await Promise.resolve();
    });
    await session.restart();
    await settle(session);
    expect(vi.mocked(old.runtime.processes.startShell).mock.calls.length).toBe(1);
  });

  it("初期の状態に戻すと、前の出力を消す", async () => {
    const { session, log, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    await session.run();
    await vi.advanceTimersByTimeAsync(0);
    latest().handles.at(-1)?.output.append("old\r\n");
    const before = await log();
    expect(logText(before.getSnapshot())).toContain("output:old");
    await session.reset();
    await settle(session);
    const after = await log();
    expect({
      replaced: after !== before,
      old: logText(after.getSnapshot()).includes("output:old"),
    }).toStrictEqual({ replaced: true, old: false });
  });

  it("端末の大きさを、動いているプロセスと後から起動するプロセスに渡す", async () => {
    const { session, terminal, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    (await terminal()).resize({ cols: 80, rows: 24 });
    await session.run();
    await vi.advanceTimersByTimeAsync(0);
    const [shell, , auth] = latest().handles;
    const sizes = (handle?: FakeHandle) => handle && vi.mocked(handle.resize).mock.calls;
    const size = [[{ cols: 80, rows: 24 }]];
    expect({ shell: sizes(shell), auth: sizes(auth) }).toStrictEqual({ shell: size, auth: size });
  });
});

describe("保存を待つ変更", () => {
  /** 次の保存の書き込みを止める。返す関数で終わらせる。 */
  const holdSave = (workspace: ReturnType<typeof fakeWorkspace>["workspace"]) => {
    let release: () => void = () => undefined;
    workspace.save.mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    return () => release();
  };

  it("訪問者が変えると立て、その変更の保存が通ると戻す", async () => {
    const { session, visitor, latest } = setup();
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    const changed = session.savePending.getSnapshot();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({ changed, saved: session.savePending.getSnapshot() }).toStrictEqual({
      changed: true,
      saved: false,
    });
  });

  it("再訪で、訪問者が操作する前に npm install が書いたファイルでは立てない", async () => {
    const { session, saves, latest } = setup({ kind: "saved", record: savedRecord });
    await settle(session);
    latest().change("package-lock.json", "{}");
    const changed = session.savePending.getSnapshot();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({ changed, saves: saves.length }).toStrictEqual({ changed: false, saves: 1 });
  });

  it("書き込みの途中は立てたままにする", async () => {
    const { session, workspace, visitor, latest } = setup();
    await settle(session);
    const release = holdSave(workspace);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const writing = session.savePending.getSnapshot();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect({ writing, saved: session.savePending.getSnapshot() }).toStrictEqual({
      writing: true,
      saved: false,
    });
  });

  it("同じ中身の書き込みの途中に読み直しても、その書き込みが通るまで立てたままにする", async () => {
    const { session, workspace, visitor, latest } = setup();
    await settle(session);
    const release = holdSave(workspace);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    latest().change("index.js", "c");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const reread = session.savePending.getSnapshot();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect({ reread, saved: session.savePending.getSnapshot() }).toStrictEqual({
      reread: true,
      saved: false,
    });
  });

  it("読み込みの途中に来た変更は、前の読み込みの保存が通っても立てたままにする", async () => {
    const { session, workspace, visitor, latest } = setup();
    await settle(session);
    const fake = latest();
    let finishRead: () => void = () => undefined;
    fake.readAll.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (finishRead = resolve));
      return [{ path: "index.js", kind: "file", size: 3, text: "old" }];
    });
    const release = holdSave(workspace);
    await (await visitor()).files.write("index.js", "c");
    fake.change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    fake.change("index.js", "d");
    finishRead();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await vi.advanceTimersByTimeAsync(0);
    const firstSaved = session.savePending.getSnapshot();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({ firstSaved, saved: session.savePending.getSnapshot() }).toStrictEqual({
      firstSaved: true,
      saved: false,
    });
  });

  it("保存のために作業ディレクトリを読めなかったときは、立てたままにする", async () => {
    const { session, visitor, latest } = setup();
    await settle(session);
    latest().readAll.mockRejectedValueOnce(new Error("読めない"));
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(session.savePending.getSnapshot()).toBe(true);
  });

  it("IndexedDB を読めないページでは、書き込みを終えても立てたままにする", async () => {
    const { session, visitor, latest } = setup({ kind: "unavailable" });
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(session.savePending.getSnapshot()).toBe(true);
  });

  it("起動する前に替えた SQL でも立てる", async () => {
    const { session } = setup({ kind: "empty" }, { database: true });
    session.setSqlQuery("SELECT 2;");
    expect(session.savePending.getSnapshot()).toBe(true);
  });

  it("保存の時が来る前に起動し直しても、起動し直す前の読み込みを保存したら戻す", async () => {
    const { session, visitor, latest } = setup();
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await session.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.savePending.getSnapshot()).toBe(false);
  });

  it("初期の状態に戻すと戻し、戻した後の npm install のファイルでは立てない", async () => {
    const { session, visitor, latest } = setup({ kind: "unavailable" });
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
    await session.reset();
    await settle(session);
    latest().change("package-lock.json", "{}");
    expect(session.savePending.getSnapshot()).toBe(false);
  });

  it("files.write の実行中（未解決）の時点で立て、通知がなくても保存が通ると戻す", async () => {
    const { session, saves, visitor, latest } = setup();
    await settle(session);
    const fake = latest();
    let finishWrite: () => void = () => undefined;
    vi.mocked(fake.runtime.files.write).mockImplementationOnce(async (path, text) => {
      await new Promise<void>((resolve) => (finishWrite = resolve));
      fake.contents.set(path, text);
    });
    const writing = (await visitor()).files.write("index.js", "c");
    const whileWriting = session.savePending.getSnapshot();
    finishWrite();
    await writing;
    const beforeNotify = session.savePending.getSnapshot();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      whileWriting,
      beforeNotify,
      afterSave: session.savePending.getSnapshot(),
      saved: saves.map((record) => record.files["index.js"]),
    }).toStrictEqual({
      whileWriting: true,
      beforeNotify: true,
      afterSave: false,
      saved: ["c"],
    });
  });

  it("IndexedDB を読めないページでも、files.write の実行中と通知前から立てる", async () => {
    const { session, visitor, latest } = setup({ kind: "unavailable" });
    await settle(session);
    const fake = latest();
    let finishWrite: () => void = () => undefined;
    vi.mocked(fake.runtime.files.write).mockImplementationOnce(async (path, text) => {
      await new Promise<void>((resolve) => (finishWrite = resolve));
      fake.contents.set(path, text);
    });
    const writing = (await visitor()).files.write("index.js", "c");
    const whileWriting = session.savePending.getSnapshot();
    finishWrite();
    await writing;
    const beforeNotify = session.savePending.getSnapshot();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      whileWriting,
      beforeNotify,
      afterDelay: session.savePending.getSnapshot(),
    }).toStrictEqual({
      whileWriting: true,
      beforeNotify: true,
      afterDelay: true,
    });
  });

  it("files.write の完了前に先行の保存が通っても戻さず、書き込み後の保存完了で戻す", async () => {
    const { session, saves, visitor, latest } = setup();
    await settle(session);
    const fake = latest();
    const v = await visitor();
    await v.files.write("index.js", "first");
    let finishSecond: () => void = () => undefined;
    vi.mocked(fake.runtime.files.write).mockImplementationOnce(async (path, text) => {
      await new Promise<void>((resolve) => (finishSecond = resolve));
      fake.contents.set(path, text);
    });
    const secondWrite = v.files.write("index.js", "second");
    // 先行の保存は "first" を読んで通るが、2 回目の書き込みが終わるまで戻らない
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const afterFirstSave = session.savePending.getSnapshot();
    finishSecond();
    await secondWrite;
    const afterSecondWrite = session.savePending.getSnapshot();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      afterFirstSave,
      afterSecondWrite,
      afterSecondSave: session.savePending.getSnapshot(),
      saved: saves.map((record) => record.files["index.js"]),
    }).toStrictEqual({
      afterFirstSave: true,
      afterSecondWrite: true,
      afterSecondSave: false,
      saved: ["first", "second"],
    });
  });

  it.each([
    [
      "createDirectory",
      (
        latest: () => ReturnType<typeof fakeRuntime>,
        v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>,
      ) => {
        vi.mocked(latest().runtime.files.createDirectory).mockRejectedValueOnce(
          new Error("作れない"),
        );
        return v.files.createDirectory("src");
      },
      "作れない",
    ],
    [
      "rename",
      (
        latest: () => ReturnType<typeof fakeRuntime>,
        v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>,
      ) => {
        vi.mocked(latest().runtime.files.rename).mockRejectedValueOnce(new Error("変えられない"));
        return v.files.rename("index.js", "main.js");
      },
      "変えられない",
    ],
    [
      "remove",
      (
        latest: () => ReturnType<typeof fakeRuntime>,
        v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>,
      ) => {
        vi.mocked(latest().runtime.files.remove).mockRejectedValueOnce(new Error("消せない"));
        return v.files.remove("index.js");
      },
      "消せない",
    ],
  ])(
    "画面に入力が残らない %s の失敗では savePending を張り付かせない",
    async (_label, operate, message) => {
      const { session, visitor, latest } = setup();
      await settle(session);
      const v = await visitor();
      await expect(operate(latest, v)).rejects.toThrow(message);
      expect(session.savePending.getSnapshot()).toBe(false);
    },
  );

  it("ツリーからの新規ファイル作成は実行中だけ savePending を立て、失敗後は戻す", async () => {
    const { session, visitor, latest } = setup();
    await settle(session);
    const v = await visitor();
    let rejectCreate: (error: Error) => void = () => undefined;
    vi.mocked(latest().runtime.files.write).mockImplementationOnce(
      () => new Promise<void>((_resolve, reject) => (rejectCreate = reject)),
    );
    const creating = v.files.write("new.js", "");
    const whileCreating = session.savePending.getSnapshot();
    rejectCreate(new Error("作れない"));
    await expect(creating).rejects.toThrow("作れない");
    expect({
      whileCreating,
      afterFail: session.savePending.getSnapshot(),
      saveFailed: session.saveFailed.getSnapshot(),
    }).toStrictEqual({
      whileCreating: true,
      afterFail: false,
      saveFailed: false,
    });
  });

  it("syncFile 経由で既存ファイルを空文字列に編集して失敗しても savePending を維持する", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { session, editorFiles, latest } = setup();
      await settle(session);
      const ef = await editorFiles();
      let editorText = "a";
      const doc: EditorDocument = {
        read: () => editorText,
        replace: (next) => {
          editorText = next;
        },
        setEditable: () => undefined,
      };
      const conn = syncFile(ef, "index.js", doc);
      await vi.advanceTimersByTimeAsync(0);

      vi.mocked(latest().runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
      editorText = "";
      conn.input("");
      await vi.advanceTimersByTimeAsync(0);
      conn.close();
      expect(session.savePending.getSnapshot()).toBe(true);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("canSave が false でも syncFile 経由で書き込み失敗すると savePending を維持する", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { session, editorFiles, latest } = setup({ kind: "unavailable" });
      await settle(session);
      const ef = await editorFiles();
      let editorText = "a";
      const doc: EditorDocument = {
        read: () => editorText,
        replace: (next) => {
          editorText = next;
        },
        setEditable: () => undefined,
      };
      const conn = syncFile(ef, "index.js", doc);
      await vi.advanceTimersByTimeAsync(0);

      vi.mocked(latest().runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
      editorText = "unsaved";
      conn.input("unsaved");
      await vi.advanceTimersByTimeAsync(0);
      conn.close();
      expect({
        canSave: session.canSave,
        savePending: session.savePending.getSnapshot(),
      }).toStrictEqual({
        canSave: false,
        savePending: true,
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("syncFile 経由で editorFiles.write が失敗しても未反映の入力が残る間は savePending を維持し、別ファイルの保存では外さず、同ファイルの再入力と保存完了で外す", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { session, saves, visitor, editorFiles, latest } = setup();
      await settle(session);
      const v = await visitor();
      const ef = await editorFiles();
      let editorText = "a";
      const doc: EditorDocument = {
        read: () => editorText,
        replace: (next) => {
          editorText = next;
        },
        setEditable: () => undefined,
      };
      const conn = syncFile(ef, "index.js", doc);
      await vi.advanceTimersByTimeAsync(0);

      // index.js の書き込みを失敗させると、エディタに入力が残った状態で savePending が true のままになる
      vi.mocked(latest().runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
      editorText = "unsaved";
      conn.input("unsaved");
      await vi.advanceTimersByTimeAsync(0);
      const afterFail = session.savePending.getSnapshot();

      // 別のファイルを編集して保存が終わっても、index.js の未反映失敗が残るので true のまま
      await v.files.write("other.js", "ok");
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
      const afterOtherSaved = session.savePending.getSnapshot();

      // 同じ index.js に再入力して書き込みが成功し、保存が完了すると false に戻る
      editorText = "fixed";
      conn.input("fixed");
      await vi.advanceTimersByTimeAsync(0);
      const beforeRetrySaved = session.savePending.getSnapshot();
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

      conn.close();
      expect({
        editorText,
        afterFail,
        afterOtherSaved,
        beforeRetrySaved,
        afterRetrySaved: session.savePending.getSnapshot(),
        lastSavedIndex: saves.at(-1)?.files["index.js"],
      }).toStrictEqual({
        editorText: "fixed",
        afterFail: true,
        afterOtherSaved: true,
        beforeRetrySaved: true,
        afterRetrySaved: false,
        lastSavedIndex: "fixed",
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("古い editorFiles.write が遅れて reject しても、待っていた新しい editorFiles.write が成功すれば savePending を戻さない", async () => {
    const { session, editorFiles, latest } = setup();
    await settle(session);
    const ef = await editorFiles();
    let rejectOld: (error: Error) => void = () => undefined;
    vi.mocked(latest().runtime.files.write).mockImplementationOnce(
      () => new Promise<void>((_resolve, reject) => (rejectOld = reject)),
    );
    const oldWrite = ef.write("index.js", "old");
    const newWrite = ef.write("index.js", "new");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    rejectOld(new Error("遅延失敗"));
    await expect(oldWrite).rejects.toThrow("遅延失敗");
    await newWrite;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(session.savePending.getSnapshot()).toBe(false);
  });

  it("未反映の editorFiles.write 失敗は reset と remove の成功で解除される", async () => {
    const { session, visitor, editorFiles, latest } = setup();
    await settle(session);
    const v = await visitor();
    const ef = await editorFiles();
    vi.mocked(latest().runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
    await expect(ef.write("index.js", "unsaved")).rejects.toThrow("書けない");
    const afterFail = session.savePending.getSnapshot();

    // remove が成功すると消えたファイルの失敗印は外れ、remove 自体の保存完了で false になる
    await v.files.remove("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const afterRemoveSaved = session.savePending.getSnapshot();

    // 再び失敗させたあと reset で解除される
    vi.mocked(latest().runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
    await expect(ef.write("other.js", "unsaved")).rejects.toThrow("書けない");
    await session.reset();
    await settle(session);
    expect({
      afterFail,
      afterRemoveSaved,
      afterReset: session.savePending.getSnapshot(),
    }).toStrictEqual({
      afterFail: true,
      afterRemoveSaved: false,
      afterReset: false,
    });
  });

  it.each([
    [
      "remove",
      (v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>) => v.files.remove("dir"),
    ],
    [
      "rename",
      (v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>) =>
        v.files.rename("dir", "dir2"),
    ],
  ])(
    "親 dir の %s は前の editorFiles.write の reject を待って実行し、印を残さず、後の同名ファイルの新規失敗は保持する",
    async (_label, operateDir) => {
      const { session, visitor, editorFiles, latest } = setup();
      await settle(session);
      const v = await visitor();
      const ef = await editorFiles();
      let rejectStale: (error: Error) => void = () => undefined;
      vi.mocked(latest().runtime.files.write).mockImplementationOnce(
        () => new Promise<void>((_resolve, reject) => (rejectStale = reject)),
      );
      const staleWrite = ef.write("dir/t.js", "old");
      const operating = operateDir(v);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
      expect([
        vi.mocked(latest().runtime.files.remove).mock.calls,
        vi.mocked(latest().runtime.files.rename).mock.calls,
      ]).toStrictEqual([[], []]);
      rejectStale(new Error("遅延失敗"));
      await expect(staleWrite).rejects.toThrow("遅延失敗");
      await operating;
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
      const afterStaleReject = session.savePending.getSnapshot();

      // 削除や名前変更の後に同名で作り直したファイルの新しい失敗は保持する
      vi.mocked(latest().runtime.files.write).mockRejectedValueOnce(new Error("新しい失敗"));
      await expect(ef.write("dir/t.js", "new")).rejects.toThrow("新しい失敗");
      const afterRecreatedReject = session.savePending.getSnapshot();

      expect({ afterStaleReject, afterRecreatedReject }).toStrictEqual({
        afterStaleReject: false,
        afterRecreatedReject: true,
      });
    },
  );

  it("ほかに未保存の変更があるときの files.write 失敗では立てたままにする", async () => {
    const { session, visitor, latest } = setup();
    await settle(session);
    const v = await visitor();
    await v.files.write("index.js", "first");
    vi.mocked(latest().runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
    await expect(v.files.write("index.js", "second")).rejects.toThrow("書けない");
    expect(session.savePending.getSnapshot()).toBe(true);
  });

  it("保存しないパスへの書き込みと除外パス同士の rename では立てない", async () => {
    const { session, visitor } = setup({ kind: "unavailable" });
    await settle(session);
    const v = await visitor();
    await v.files.write(".env", "SECRET=1");
    await v.files.write("node_modules/pkg/index.js", "x");
    await v.files.createDirectory("dist/sub");
    await v.files.rename(".env", ".env.local");
    await v.files.remove("dist/sub");
    expect(session.savePending.getSnapshot()).toBe(false);
  });

  it.each([
    [
      "createDirectory",
      (v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>) =>
        v.files.createDirectory("src"),
    ],
    [
      "rename（通常）",
      (v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>) =>
        v.files.rename("index.js", "main.js"),
    ],
    [
      "rename（除外から通常へ）",
      (v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>) =>
        v.files.rename(".env", "app.txt"),
    ],
    [
      "rename（通常から除外へ）",
      (v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>) =>
        v.files.rename("index.js", ".env"),
    ],
    [
      "remove",
      (v: Awaited<ReturnType<ReturnType<typeof setup>["visitor"]>>) => v.files.remove("index.js"),
    ],
  ])("%s でも変更通知の前に立て、保存が通ると戻す", async (_label, operate) => {
    const { session, visitor } = setup();
    await settle(session);
    const v = await visitor();
    const pending = operate(v);
    const whileRunning = session.savePending.getSnapshot();
    await pending;
    const beforeNotify = session.savePending.getSnapshot();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      whileRunning,
      beforeNotify,
      afterSave: session.savePending.getSnapshot(),
    }).toStrictEqual({
      whileRunning: true,
      beforeNotify: true,
      afterSave: false,
    });
  });
});

describe("単独の画面の書き込みの順番", () => {
  /** 書き込み、名前の変更、削除が中身に反映される偽の実行環境で起動する。hold は、次の書き込みを返す関数を呼ぶまで反映しない。 */
  const prepare = async () => {
    const page = setup();
    await settle(page.session);
    const ef = await page.editorFiles();
    const v = await page.visitor();
    const fake = page.latest();
    const { files } = fake.runtime;
    const under = (path: string) =>
      [...fake.contents.keys()].filter((key) => key === path || key.startsWith(`${path}/`));
    vi.mocked(files.remove).mockImplementation(async (path) => {
      for (const key of under(path)) fake.contents.delete(key);
    });
    vi.mocked(files.rename).mockImplementation(async (from, to) => {
      for (const key of under(from)) {
        fake.contents.set(`${to}${key.slice(from.length)}`, fake.contents.get(key) ?? "");
        fake.contents.delete(key);
      }
    });
    const hold = () => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      vi.mocked(files.write).mockImplementationOnce(async (path, text) => {
        await gate;
        fake.contents.set(path, text);
      });
      return () => release();
    };
    const writes = () => vi.mocked(files.write).mock.calls;
    return { ...page, ef, v, fake, hold, writes };
  };

  it("同じパスへの files.write と editorFiles.write は前の書き込みの後に実行し、他のパスは待たせない", async () => {
    const p = await prepare();
    const release = p.hold();
    void p.ef.write("index.js", "a");
    void p.v.files.write("index.js", "ab");
    void p.ef.write("other.js", "x");
    await vi.advanceTimersByTimeAsync(0);
    const before = p.writes().map(([, text]) => text);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect([before, p.fake.contents.get("index.js")]).toStrictEqual([["a", "x"], "ab"]);
  });

  it.each([
    ["ファイルの名前の変更", "index.js", "index.js", "x.js", { "x.js": "ab" }],
    ["ディレクトリの名前の変更", "dir/t.js", "dir", "dir2", { "dir2/t.js": "ab" }],
    ["ファイルの削除", "index.js", "index.js", undefined, {}],
    ["ディレクトリの削除", "dir/t.js", "dir", undefined, {}],
  ])("打った直後の%sで、最新の中身が残り、元のパスが戻らない", async (_, file, from, to, moved) => {
    const p = await prepare();
    const release = p.hold();
    void p.ef.write(file, "a");
    void p.ef.write(file, "ab");
    const operating = to === undefined ? p.v.files.remove(from) : p.v.files.rename(from, to);
    release();
    await operating;
    await vi.advanceTimersByTimeAsync(0);
    const {
      "package.json": _package,
      "index.js": index,
      ...rest
    } = Object.fromEntries(p.fake.contents);
    expect({
      ...rest,
      ...(file !== "index.js" || index === undefined ? {} : { index }),
    }).toStrictEqual(moved);
  });

  it("名前の変更を待つ間の、元と先のパスへの書き込みは、名前の変更の後に実行する", async () => {
    const p = await prepare();
    const release = p.hold();
    void p.ef.write("index.js", "a");
    void p.v.files.rename("index.js", "x.js");
    void p.ef.write("x.js", "to");
    void p.ef.write("index.js", "from");
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect([p.fake.contents.get("x.js"), p.fake.contents.get("index.js")]).toStrictEqual([
      "to",
      "from",
    ]);
  });

  it.each(["write", "rename", "remove"] as const)(
    "前の書き込みが失敗しても、次の %s は実行する",
    async (operation) => {
      const p = await prepare();
      vi.mocked(p.fake.runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
      const first = expect(p.ef.write("index.js", "a")).rejects.toThrow("書けない");
      await {
        write: () => p.ef.write("index.js", "b"),
        rename: () => p.v.files.rename("index.js", "x.js"),
        remove: () => p.v.files.remove("index.js"),
      }[operation]();
      await first;
      expect([p.fake.contents.get("index.js"), p.fake.contents.has("x.js")]).toStrictEqual(
        { write: ["b", false], rename: [undefined, true], remove: [undefined, false] }[operation],
      );
    },
  );

  it.each(["dir", "dir/sub", "dir/sub/deep"])(
    "削除を待つ間に作った %s は、削除の後に作って残る",
    async (created) => {
      const p = await prepare();
      const directories = new Set<string>();
      vi.mocked(p.fake.runtime.files.createDirectory).mockImplementation(async (path) => {
        directories.add(path);
      });
      vi.mocked(p.fake.runtime.files.remove).mockImplementation(async () => {
        directories.clear();
      });
      const release = p.hold();
      void p.ef.write("dir/sub/t.js", "a");
      void p.v.files.remove("dir/sub");
      void p.v.files.createDirectory(created);
      void p.v.files.createDirectory("other");
      await vi.advanceTimersByTimeAsync(0);
      const whileWaiting = [...directories];
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect([whileWaiting, [...directories]]).toStrictEqual([["other"], [created]]);
    },
  );

  it("ディレクトリの作成が失敗しても、次の書き込みは実行する", async () => {
    const p = await prepare();
    vi.mocked(p.fake.runtime.files.createDirectory).mockRejectedValueOnce(new Error("作れない"));
    const created = expect(p.v.files.createDirectory("dir")).rejects.toThrow("作れない");
    await p.ef.write("dir/t.js", "b");
    await created;
    expect(p.fake.contents.get("dir/t.js")).toBe("b");
  });

  it("順番を待つ間は savePending を保ち、全て終わって保存すると下ろす", async () => {
    const p = await prepare();
    const first = p.hold();
    const second = p.hold();
    void p.ef.write("index.js", "a");
    void p.ef.write("index.js", "ab");
    await vi.advanceTimersByTimeAsync(0);
    first();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const between = p.session.savePending.getSnapshot();
    second();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([between, p.session.savePending.getSnapshot()]).toStrictEqual([true, false]);
  });

  it.each(["index.js", ".env", "dist/out.js"])(
    "打った直後の起動し直しは書き込みを待ち、%s の最新の中身で起動する",
    async (path) => {
      const p = await prepare();
      const release = p.hold();
      void p.ef.write(path, "a");
      void p.ef.write(path, "ab");
      const restarting = p.session.restart();
      await vi.advanceTimersByTimeAsync(0);
      const bootsWhileWaiting = p.booted.length;
      release();
      await restarting;
      expect([
        bootsWhileWaiting,
        p.booted.at(-1)?.[path],
        p.session.restartWarning.getSnapshot(),
      ]).toStrictEqual([1, "ab", undefined]);
    },
  );

  it("書き込みが上限で終わらない起動し直しは、読めた中身で起動して知らせを出し、残りの書き込みを実行しない", async () => {
    const p = await prepare();
    await p.ef.write("index.js", "done");
    const release = p.hold();
    void p.ef.write("index.js", "a");
    void p.ef.write("index.js", "ab");
    const restarting = p.session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS - 1);
    const bootsBeforeLimit = p.booted.length;
    await vi.advanceTimersByTimeAsync(1);
    await restarting;
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect({
      bootsBeforeLimit,
      booted: p.booted.at(-1)?.["index.js"],
      readFailed: p.session.restartWarning.getSnapshot(),
      oldWrites: p.writes().map(([, text]) => text),
      newWrites: vi.mocked(p.latest().runtime.files.write).mock.calls,
    }).toStrictEqual({
      bootsBeforeLimit: 1,
      booted: "done",
      readFailed: "write-unfinished",
      oldWrites: ["done", "a"],
      newWrites: [],
    });
  });

  it("初期の状態に戻すときは書き込みを待たず、待っている書き込みを実行しない", async () => {
    const p = await prepare();
    const release = p.hold();
    void p.ef.write("index.js", "x");
    void p.ef.write("index.js", "xy");
    await p.session.reset();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect([p.booted.at(-1), p.writes().length]).toStrictEqual([project.files, 1]);
  });
});

describe("単独の画面の開き直しと失敗の印", () => {
  const prepare = async () => {
    const page = setup();
    await settle(page.session);
    const ef = await page.editorFiles();
    const v = await page.visitor();
    const fake = page.latest();
    const { files } = fake.runtime;
    /** 次の操作を、返す関数を呼ぶまで終わらせない。error を渡すと失敗させる。 */
    const hold = (operation: "write" | "rename" | "remove") => {
      let release: (error?: Error) => void = () => undefined;
      const gate = new Promise<void>((resolve, reject) => {
        release = (error) => (error ? reject(error) : resolve());
      });
      vi.mocked(files[operation]).mockImplementationOnce(async (path: string, text?: string) => {
        await gate;
        if (operation === "write" && text !== undefined) fake.contents.set(path, text);
      });
      return (error?: Error) => release(error);
    };
    const open = (path: string) => {
      let text = "";
      const document: EditorDocument = {
        read: () => text,
        replace: (next) => {
          text = next;
        },
        setEditable: () => undefined,
      };
      return { connection: syncFile(ef, path, document), shown: () => text };
    };
    return { ...page, ef, v, fake, hold, open };
  };

  it("打った直後に開き直すと、書き込みの後に読んで最新の中身を出す", async () => {
    const p = await prepare();
    const release = p.hold("write");
    const first = p.open("index.js");
    await vi.advanceTimersByTimeAsync(0);
    first.connection.input("typed");
    first.connection.close();
    vi.mocked(p.fake.runtime.files.read).mockClear();
    const reopened = p.open("index.js");
    await vi.advanceTimersByTimeAsync(0);
    const readsWhileWriting = vi.mocked(p.fake.runtime.files.read).mock.calls.length;
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect([readsWhileWriting, reopened.shown()]).toStrictEqual([0, "typed"]);
  });

  it("終わらない読み込みは、後の書き込み、手動の保存、起動し直しを待たせない", async () => {
    const p = await prepare();
    vi.mocked(p.fake.runtime.files.read).mockImplementationOnce(() => new Promise(() => undefined));
    void p.ef.read("index.js");
    await p.ef.write("index.js", "next");
    await p.session.save();
    await p.session.restart();
    expect([p.fake.contents.get("index.js"), p.booted.at(-1)?.["index.js"]]).toStrictEqual([
      "next",
      "next",
    ]);
  });

  it("親ディレクトリの名前の変更を待つ間の読み込みは、変更の後に実行し、ツリー側の files.read は待たせない", async () => {
    const p = await prepare();
    const release = p.hold("rename");
    void p.v.files.rename("dir", "dir2");
    vi.mocked(p.fake.runtime.files.read).mockClear();
    void p.ef.read("dir2/t.js");
    await vi.advanceTimersByTimeAsync(0);
    const editorReads = vi.mocked(p.fake.runtime.files.read).mock.calls.length;
    void p.v.files.read("dir2/t.js");
    const treeReads = vi.mocked(p.fake.runtime.files.read).mock.calls.length;
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      editorReads,
      treeReads,
      vi.mocked(p.fake.runtime.files.read).mock.calls.length,
    ]).toStrictEqual([0, 1, 2]);
  });

  it.each(["rename", "remove"] as const)(
    "親ディレクトリの %s の後に呼んだ書き込みが失敗すると、保存待ちと手動の保存の failed が残る",
    async (operation) => {
      const p = await prepare();
      const release = p.hold(operation);
      const operating =
        operation === "rename" ? p.v.files.rename("dir", "dir2") : p.v.files.remove("dir");
      vi.mocked(p.fake.runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
      const failed = expect(p.ef.write("dir/t.js", "after")).rejects.toThrow("書けない");
      release();
      await operating;
      await failed;
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
      const pending = p.session.savePending.getSnapshot();
      expect([pending, (await p.session.save()).result]).toStrictEqual([true, "failed"]);
    },
  );

  it.each([
    ["成功すると印が消える", undefined, false],
    ["失敗すると印が残る", new Error("変えられない"), true],
  ])("名前の変更の前に呼んだ書き込みの失敗は、名前の変更が%s", async (_, error, expected) => {
    const p = await prepare();
    const releaseWrite = p.hold("write");
    const releaseRename = p.hold("rename");
    const written = expect(p.ef.write("dir/t.js", "before")).rejects.toThrow("書けない");
    const renamed = p.v.files.rename("dir", "dir2").catch(() => undefined);
    releaseWrite(new Error("書けない"));
    await written;
    releaseRename(error);
    await renamed;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(p.session.savePending.getSnapshot()).toBe(expected);
  });

  it("読み込めない起動し直しは、書き込みが終わらなくても読み込みの知らせを出し、次の起動し直しで消える", async () => {
    const p = await prepare();
    p.hold("write");
    void p.ef.write("index.js", "a");
    p.fake.readAll.mockRejectedValueOnce(new Error("読めない"));
    const restarting = p.session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    const first = p.session.restartWarning.getSnapshot();
    await p.session.restart();
    expect([first, p.session.restartWarning.getSnapshot()]).toStrictEqual([
      "read-failed",
      undefined,
    ]);
  });
});

describe("パッケージを取得できない失敗", () => {
  const OUTPUT =
    "\u001B[1mnpm\u001B[22m \u001B[31merror\u001B[39m \u001B[94mcode\u001B[39m ECONNREFUSED\r\n";
  const failedInShell = async (options?: Parameters<typeof setup>[1]) => {
    const fixture = setup({ kind: "empty" }, options);
    await settle(fixture.session);
    const shell = fixture.latest().handles[0];
    if (!shell) throw new Error("シェルが無い");
    shell.output.append(OUTPUT);
    return { ...fixture, shell };
  };

  it("シェルの出力に現れるたびに数える", async () => {
    const { session, shell } = await failedInShell();
    shell.output.append("$ ");
    shell.output.append(OUTPUT);
    expect(session.terminalFetchFailures.getSnapshot()).toBe(2);
  });

  it("シェルの出力の失敗の種類が替わると、新しい種類にする", async () => {
    const { session, shell } = await failedInShell();
    const first = session.terminalFetchFailureKind.getSnapshot();
    shell.output.append("npm error code E503\r\n");
    expect([first, session.terminalFetchFailureKind.getSnapshot()]).toStrictEqual([
      "source",
      "registry",
    ]);
  });

  it("「実行」を押すと 0 に戻す", async () => {
    const { session } = await failedInShell();
    await session.run();
    expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
  });

  it("「実行環境を再起動」を押すと 0 に戻し、前のシェルの出力は数えない", async () => {
    const { session, shell } = await failedInShell();
    await session.restart();
    shell.output.append(OUTPUT);
    expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
  });

  it("「初期の状態に戻す」を押すと 0 に戻し、戻している間と後の前のシェルの失敗は数えない", async () => {
    const { session, shell, workspace } = await failedInShell();
    workspace.clear.mockImplementationOnce(async () => {
      shell.output.append(OUTPUT);
      return undefined;
    });
    await session.reset();
    shell.output.append(OUTPUT);
    expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
  });

  it("「初期の状態に戻す」の確定では、前のシェルの失敗を数えず、当てられなかった書き換えを知らせる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { session, shell, workspace, boot } = await failedInShell();
    const start = boot.getMockImplementation();
    if (!start) throw new Error("起動が無い");
    boot.mockImplementationOnce(async (options) => {
      const runtime = await start(options);
      runtime.files.write = vi.fn().mockRejectedValue(new Error("書けない"));
      return runtime;
    });
    workspace.clear.mockImplementationOnce(async () => {
      shell.output.append(OUTPUT);
      return undefined;
    });
    session.pendingReset.start();
    await session.pendingReset.files.getSnapshot()?.write("index.js", "typed");
    await vi.waitFor(() => expect(session.pendingReset.state.getSnapshot()).toBe("none"));
    expect([
      session.terminalFetchFailures.getSnapshot(),
      session.pendingReset.failedPaths.getSnapshot(),
    ]).toStrictEqual([0, ["index.js"]]);
  });

  it("「初期の状態に戻す」の確定待ちで 0 に戻し、取り消しても出し直さない", async () => {
    const { session } = await failedInShell();
    session.pendingReset.start();
    const pending = session.terminalFetchFailures.getSnapshot();
    session.pendingReset.undo();
    expect([pending, session.terminalFetchFailures.getSnapshot()]).toStrictEqual([0, 0]);
  });

  it("「初期の状態に戻す」の確定待ちの間に届いた失敗は、確定で消す", async () => {
    const { session, shell } = await failedInShell();
    session.pendingReset.start();
    shell.output.append(OUTPUT);
    await session.pendingReset.commit();
    expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
  });

  it("「初期の状態に戻す」に失敗して残ったシェルの失敗は、また数える", async () => {
    const { session, shell, workspace } = await failedInShell();
    workspace.clear.mockRejectedValueOnce(new Error("消せない"));
    await session.reset().catch(() => undefined);
    shell.output.append(OUTPUT);
    expect(session.terminalFetchFailures.getSnapshot()).toBe(1);
  });

  it("「初期の状態に戻す」が確定の直前の確認に移って残ったシェルの失敗は、また数える", async () => {
    // constraint: 保存する DB の印が無いと、前に書き換えた扱いになり、確定を始める前に確認に移る
    stubCleanMark();
    const { session, shell } = await failedInShell({ database: true });
    session.pendingReset.start();
    // constraint: 確定を始めた後に書き換わった扱いにして、消す直前の確認だけを投げさせる
    session.pendingReset.state.subscribe(() => {
      if (session.pendingReset.state.getSnapshot() !== "committing") return;
      vi.spyOn(session.databaseWritten, "getSnapshot").mockReturnValue(true);
    });
    await expect(session.pendingReset.commit()).resolves.toBe(false);
    expect(session.pendingReset.confirmRequested.getSnapshot()).toBe(true);
    shell.output.append(OUTPUT);
    expect(session.terminalFetchFailures.getSnapshot()).toBe(1);
  });

  it.each(["restart", "reset"] as const)(
    "%s の途中に「初期の状態に戻す」をもう 1 回呼んでも、前のシェルの失敗は数えない",
    async (operation) => {
      const { session, shell, workspace, latest } = await failedInShell();
      let finish: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (finish = resolve));
      const { readAll } = latest();
      const first = operation === "restart" ? readAll : workspace.clear;
      if (operation === "restart") readAll.mockImplementationOnce(() => held.then(() => []));
      else workspace.clear.mockImplementationOnce(() => held.then(() => undefined));
      const running = session[operation]();
      await vi.waitFor(() => expect(first).toHaveBeenCalled());
      await session.reset();
      shell.output.append(OUTPUT);
      expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
      finish();
      await running;
    },
  );

  it("再起動の読み込みの途中に届く前のシェルの失敗は、数えない", async () => {
    const { session, shell, latest } = await failedInShell();
    let finishRead: () => void = () => undefined;
    latest().readAll.mockImplementationOnce(
      () => new Promise((resolve) => (finishRead = () => resolve([]))),
    );
    const restarting = session.restart();
    await vi.waitFor(() => expect(latest().readAll).toHaveBeenCalled());
    shell.output.append(OUTPUT);
    finishRead();
    await restarting;
    expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
  });
});

describe("記事の埋め込み（embedded）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setupEmbedded(
    saved: WorkspaceLoad<unknown> = { kind: "empty" },
    {
      database = false,
      holdBoot = false,
      installExit = 0,
      workdir = () => ({}),
      checkSupport,
      writeTimeoutMs,
      onBootStart,
      reportsBoot,
      bridgeEvents = [],
      onBootOptions,
      customizeFake,
    }: {
      database?: boolean;
      holdBoot?: boolean;
      installExit?: InstallExit;
      workdir?: () => Readonly<Record<string, string>>;
      checkSupport?: NodeSessionOptions["checkSupport"];
      writeTimeoutMs?: number;
      onBootStart?: () => void;
      reportsBoot?: boolean;
      bridgeEvents?: string[];
      onBootOptions?: (options: BootOptions, attempt: number) => void;
      customizeFake?: (fake: Fake, attempt: number) => void;
    } = {},
  ) {
    const runtimes: Fake[] = [];
    const booted: BootOptions["files"][] = [];
    const bootGates: (() => void)[] = [];
    let attempt = 0;
    const boot = vi.fn(async (options: BootOptions) => {
      const { files } = options;
      attempt += 1;
      const currentAttempt = attempt;
      booted.push(files);
      onBootOptions?.(options, currentAttempt);
      if (holdBoot) {
        await new Promise<void>((resolve) => bootGates.push(resolve));
      }
      const fake = fakeRuntime(
        { ...files, ...workdir() },
        typeof installExit === "function" ? installExit() : installExit,
      );
      const baseRemove = fake.runtime.files.remove;
      fake.runtime.files.remove = vi.fn(async (path: string) => {
        await baseRemove(path);
        for (const key of fake.contents.keys()) {
          if (key === path || key.startsWith(`${path}/`)) fake.contents.delete(key);
        }
      });
      customizeFake?.(fake, currentAttempt);
      runtimes.push(fake);
      return fake.runtime;
    });
    const { workspace, saves } = fakeWorkspace();
    const databases = fakeDatabases(bridgeEvents);
    const { bridge } = fakeBridge(bridgeEvents);
    const session = createNodeSession({
      project: database ? { ...project, database: true } : project,
      saved,
      storage: workspace,
      embedded: true,
      embedId: "oauth/demo",
      boot,
      ...(checkSupport && { checkSupport }),
      ...(onBootStart && { onBootStart }),
      ...(writeTimeoutMs !== undefined && { writeTimeoutMs }),
      ...(reportsBoot !== undefined && { reportsBoot }),
      createDatabase: databases.createDatabase,
      bridge,
      now: () => 9,
    });
    return {
      session,
      boot,
      booted,
      runtimes,
      workspace,
      saves,
      databases,
      bridge,
      bridgeEvents,
      releaseBoot: (index = 0) => bootGates[index]?.(),
    };
  }

  const OUTPUT = "npm error code ECONNREFUSED\r\n";
  const failedInShell = async () => {
    const fixture = setupEmbedded();
    await settle(fixture.session);
    await fixture.session.start();
    const fake = fixture.runtimes.at(-1);
    const shell = fake?.handles[0];
    if (!fake || !shell) throw new Error("シェルが無い");
    shell.output.append(OUTPUT);
    expect(fixture.session.terminalFetchFailures.getSnapshot()).toBe(1);
    return { ...fixture, fake, shell };
  };

  it.each(["run", "restart", "reset"] as const)(
    "パッケージを取得できない失敗の数は、%s で 0 に戻る",
    async (operation) => {
      const { session } = await failedInShell();
      await session[operation]();
      expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
    },
  );

  it("再起動の読み込みの途中に届く前のシェルの失敗は、数えない", async () => {
    const { session, fake, shell } = await failedInShell();
    let finishRead: () => void = () => undefined;
    fake.readAll.mockImplementationOnce(
      () => new Promise((resolve) => (finishRead = () => resolve([]))),
    );
    const restarting = session.restart();
    await vi.waitFor(() => expect(fake.readAll).toHaveBeenCalled());
    shell.output.append(OUTPUT);
    finishRead();
    await restarting;
    expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
  });

  it("「初期の状態に戻す」の間に届く前のシェルの失敗は、数えない", async () => {
    const { session, shell, workspace } = await failedInShell();
    workspace.clear.mockImplementationOnce(async () => {
      shell.output.append(OUTPUT);
      return undefined;
    });
    await session.reset();
    expect(session.terminalFetchFailures.getSnapshot()).toBe(0);
  });

  it("枠で作った時点では boot を呼ばず、idle の状態とファイルの表を持つ", async () => {
    const { session, boot } = setupEmbedded();
    const observed1 = vi.mocked(boot).mock.calls.slice();
    const observed2 = session.startup.getSnapshot();
    const observed3 = await session.runtime.getSnapshot();
    const ws = session.workspace.getSnapshot();
    expect([
      observed1,
      observed2,
      observed3,
      ws.runtime,
      await ws.editorFiles?.read("index.js"),
    ]).toStrictEqual([[], { kind: "idle" }, { kind: "idle" }, undefined, "a"]);
  });

  it("確定待ちの間の起動し直しは、件数を 1 回だけ消す", async () => {
    const { session } = setupEmbedded();
    await settle(session);
    session.pendingReset.start();
    const before = session.errorClears.getSnapshot();
    await session.restart();
    expect(session.errorClears.getSnapshot() - before).toBe(1);
  });

  it("起動途中の書き換えが、起動後の実行環境に入る", async () => {
    const { session, runtimes, releaseBoot } = setupEmbedded({ kind: "empty" }, { holdBoot: true });
    const starting = session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "while-booting-1");
    await editorFiles.write("index.js", "while-booting-final");
    releaseBoot(0);
    await starting;
    expect(runtimes[0]?.contents.get("index.js")).toBe("while-booting-final");
  });

  it("差を書いている間に入力を続けても、最後の入力が実行環境と保存先の両方に入る", async () => {
    let editorFiles: NonNullable<
      ReturnType<NodeSession["workspace"]["getSnapshot"]>["editorFiles"]
    >;
    let injected = false;
    const { session, runtimes, saves, releaseBoot } = setupEmbedded(
      { kind: "empty" },
      {
        holdBoot: true,
        customizeFake: (fake) => {
          const originalWrite = fake.runtime.files.write;
          fake.runtime.files.write = vi.fn(async (path: string, contents: string) => {
            await originalWrite(path, contents);
            if (!injected && path === "index.js" && contents === "first-edit") {
              injected = true;
              await editorFiles.write("index.js", "final-edit");
            }
          });
        },
      },
    );
    const ef = session.workspace.getSnapshot().editorFiles;
    if (!ef) throw new Error("editorFiles が無い");
    editorFiles = ef;

    const starting = session.start();
    await editorFiles.write("index.js", "first-edit");
    releaseBoot(0);
    await starting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([
      runtimes[0]?.contents.get("index.js"),
      saves.at(-1)?.files["index.js"],
      session.savePending.getSnapshot(),
    ]).toStrictEqual(["final-edit", "final-edit", false]);
  });

  it("起動途中の package.json の書き換えが npm install の判定より先に入る", async () => {
    const installedLock = JSON.stringify({
      lockfileVersion: 3,
      packages: { "": { dependencies: { hono: "^4.0.0" } } },
    });
    const initialPkg = JSON.stringify({ dependencies: { hono: "^4.0.0" } });
    const initialLock = JSON.stringify({
      lockfileVersion: 3,
      packages: { "": { dependencies: { hono: "^4.0.0" } } },
    });
    const { session, runtimes, releaseBoot } = setupEmbedded(
      {
        kind: "saved",
        record: {
          files: { "index.js": "a", "package.json": initialPkg, "package-lock.json": initialLock },
          version: "v1",
          savedAt: 1,
        },
      },
      {
        holdBoot: true,
        workdir: () => ({ "node_modules/.package-lock.json": installedLock }),
      },
    );

    const starting = session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write(
      "package.json",
      JSON.stringify({ dependencies: { hono: "^4.0.0", zod: "^4.0.0" } }),
    );
    releaseBoot(0);
    await starting;
    await vi.advanceTimersByTimeAsync(0);

    expect(runtimes[0]?.calls).toContain("npm install --ignore-scripts (npm install)");
  });

  it("起動の前の書き換えを 500 ms 後に保存し、そのレコードで作り直すと書き換えた中身を返す", async () => {
    const { session, boot, saves } = setupEmbedded();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "before-boot-saved");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

    const observed1 = vi.mocked(boot).mock.calls.slice();
    const saved = saves.at(-1);
    const observed2 = saved?.files["index.js"];

    if (!saved) throw new Error("保存されていない");
    const reopened = setupEmbedded({ kind: "saved", record: saved });
    expect([
      observed1,
      observed2,
      await reopened.session.workspace.getSnapshot().editorFiles?.read("index.js"),
    ]).toStrictEqual([[], "before-boot-saved", "before-boot-saved"]);
  });

  it("触れた後に「実行」を押しても、起動は 1 回で、起動のコマンドも 1 組だけである", async () => {
    const { session, boot, runtimes, releaseBoot } = setupEmbedded(
      { kind: "empty" },
      { holdBoot: true },
    );
    const starting = session.start();
    const observed1 = session.startup.getSnapshot();
    const running = session.run();
    const observed2 = session.startup.getSnapshot();
    releaseBoot(0);
    await starting;
    await running;
    expect([
      observed1,
      observed2,
      vi.mocked(boot).mock.calls.length,
      runtimes[0]?.calls.filter((call) => call.startsWith("node ")),
    ]).toStrictEqual([
      { kind: "installing", autoStart: false },
      { kind: "installing", autoStart: true },
      1,
      ["node auth.js (認可サーバー)", "node client.js (クライアント)"],
    ]);
  });

  it("反映に失敗したら実行環境を破棄し、bootFailed を立て、書き換えを保存する", async () => {
    const { session, runtimes, saves, releaseBoot } = setupEmbedded(
      { kind: "empty" },
      {
        holdBoot: true,
        customizeFake: (fake) => {
          fake.runtime.files.write = vi.fn(async () => {
            throw new Error("disk full");
          });
        },
      },
    );
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    const starting = session.start();
    await editorFiles.write("index.js", "must-keep");
    releaseBoot(0);
    const result = await starting;

    const observed1 = result;
    const observed2 = vi.mocked(runtimes[0]?.runtime.dispose)?.mock.calls.length;
    const observed3 = session.bootFailed.getSnapshot();
    const observed4 = await editorFiles.read("index.js");

    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      saves.at(-1)?.files["index.js"],
    ]).toStrictEqual([
      { kind: "unavailable", reason: "failed" },
      1,
      true,
      "must-keep",
      "must-keep",
    ]);
  });

  it("起動に失敗した後は start() で起動せず、失敗した後の書き換えで起動し直せる", async () => {
    const { session, boot, runtimes, saves } = setupEmbedded();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    boot.mockRejectedValueOnce(new BootError("failed"));
    await session.start();
    const observed1 = session.bootFailed.getSnapshot();
    const observed2 = vi.mocked(boot).mock.calls.length;

    await session.start();
    const observed3 = vi.mocked(boot).mock.calls.length;

    await editorFiles.write("index.js", "fixed-after-failure");
    await session.restart();
    expect([
      observed1,
      observed2,
      observed3,
      vi.mocked(boot).mock.calls.length,
      session.bootFailed.getSnapshot(),
      saves.at(-1)?.files["index.js"],
      runtimes.at(-1)?.contents.get("index.js"),
    ]).toStrictEqual([true, 1, 1, 2, false, "fixed-after-failure", "fixed-after-failure"]);
  });

  it("起動の前の .env は表に入って起動にも渡すが、保存先には残さない", async () => {
    const { session, booted, saves } = setupEmbedded();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    await editorFiles.write("index.js", "public");
    await editorFiles.write(".env", "SECRET=1");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

    const observed1 = saves.at(-1)?.files;
    await session.start();
    expect([observed1, booted[0]?.[".env"]]).toStrictEqual([
      { "index.js": "public", "package.json": "{}" },
      "SECRET=1",
    ]);
  });

  it("起動の前の「初期の状態に戻す」で消せないときは失敗し、表の保存の監視を付け直す", async () => {
    const { session, boot, workspace, saves } = setupEmbedded();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "keep-me");
    workspace.clear.mockRejectedValueOnce(new Error("idb failed"));

    const observed1 = await session.reset().then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect([observed1, vi.mocked(boot).mock.calls, saves.at(-1)?.files["index.js"]]).toStrictEqual([
      expect.stringContaining("idb failed"),
      [],
      "keep-me",
    ]);
  });

  it("起動の前の「初期の状態に戻す」では boot を呼ばず、表と DB を初期に戻す", async () => {
    const { session, boot, databases, workspace } = setupEmbedded(
      { kind: "saved", record: savedRecord },
      { database: true },
    );
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "modified");

    await session.reset();
    expect([
      vi.mocked(boot).mock.calls,
      session.startup.getSnapshot(),
      vi.mocked(workspace.clear).mock.calls.length,
      vi.mocked(databases.clears[0])?.mock.calls.length,
      await editorFiles.read("index.js"),
    ]).toStrictEqual([[], { kind: "idle" }, 1, 1, "a"]);
  });

  it("起動の前のファイルの作成、名前の変更、移動、削除で boot を呼ばず、起動後の実行環境に反映する", async () => {
    const { session, boot, runtimes } = setupEmbedded();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    await files.write("created.js", "new-content");
    await files.createDirectory("sub");
    await files.createDirectory("empty");
    await files.rename("created.js", "sub/moved.js");
    await files.remove("index.js");

    const observed1 = vi.mocked(boot).mock.calls.slice();
    await session.start();
    expect([
      observed1,
      vi.mocked(boot).mock.calls.length,
      runtimes[0]?.contents.get("sub/moved.js"),
      runtimes[0]?.contents.has("index.js"),
      vi.mocked(runtimes[0]?.runtime.files.createDirectory)?.mock.calls,
    ]).toStrictEqual([[], 1, "new-content", false, expect.arrayContaining([["empty"]])]);
  });

  it("起動の前に作った空のディレクトリが、起動後の実行環境にも作られる", async () => {
    const { session, boot, runtimes } = setupEmbedded();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    await files.createDirectory("empty/nested");

    const observed1 = vi.mocked(boot).mock.calls.slice();
    await session.start();
    expect([
      observed1,
      vi.mocked(runtimes[0]?.runtime.files.createDirectory)?.mock.calls,
    ]).toStrictEqual([[], expect.arrayContaining([["empty"], ["empty/nested"]])]);
  });

  it("起動した後の枠の「初期の状態に戻す」では起動のコマンドを実行せず waiting-run になる", async () => {
    const { session, runtimes } = setupEmbedded();
    await session.run();
    await vi.advanceTimersByTimeAsync(0);
    const observed1 = session.startup.getSnapshot();

    await session.reset();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      session.startup.getSnapshot(),
      runtimes.at(-1)?.calls.filter((call) => call.startsWith("node ")),
    ]).toStrictEqual([{ kind: "started" }, { kind: "waiting-run" }, []]);
  });

  it("起動の前に替えた SQL を boot を呼ばずに保存する", async () => {
    const { session, boot, saves } = setupEmbedded({ kind: "empty" }, { database: true });
    session.setSqlQuery("select 42;");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([vi.mocked(boot).mock.calls, saves.at(-1)?.sql]).toStrictEqual([[], "select 42;"]);
  });

  it("起動の前の端末入力で起動を始め、ためた入力をシェルへ 1 回だけ送る", async () => {
    const { session, boot, runtimes } = setupEmbedded();
    session.workspace.getSnapshot().terminal.write("echo hi\r");
    await session.runtime.getSnapshot();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      vi.mocked(boot).mock.calls.length,
      vi.mocked(runtimes[0]?.handles[0]?.write)?.mock.calls.length,
      vi.mocked(runtimes[0]?.handles[0]?.write)?.mock.calls,
    ]).toStrictEqual([1, 1, expect.arrayContaining([["echo hi\r"]])]);
  });

  it("起動し直しの読み込み中と破棄中の書き換えも新しい実行環境に反映する", async () => {
    let releaseRead: () => void = () => undefined;
    let releaseDispose: () => void = () => undefined;
    const { session, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            await new Promise<void>((resolve) => {
              releaseRead = resolve;
            });
            return origReadAll(opts);
          });
          fake.runtime.dispose = vi.fn(
            () =>
              new Promise<void>((resolve) => {
                releaseDispose = resolve;
              }),
          );
        },
      },
    );
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(0);
    await editorFiles.write("index.js", "edited-during-read");
    releaseRead();
    await vi.advanceTimersByTimeAsync(0);

    await editorFiles.write("during-dispose.js", "created-during-dispose");
    await editorFiles.write("index.js", "edited-during-dispose");
    releaseDispose();
    await restarting;
    expect([
      runtimes.at(-1)?.contents.get("index.js"),
      runtimes.at(-1)?.contents.get("during-dispose.js"),
    ]).toStrictEqual(["edited-during-dispose", "created-during-dispose"]);
  });

  it("対応の判定が動かせないを返したら、boot を呼ばず理由を出して編集を残す", async () => {
    const { session, boot } = setupEmbedded(
      { kind: "empty" },
      { checkSupport: async () => ({ supported: false, reason: "unsupported-engine" }) },
    );
    await Promise.resolve();
    await Promise.resolve();

    const observed1 = vi.mocked(boot).mock.calls.slice();
    const observed2 = session.bootFailed.getSnapshot();
    const observed3 = session.workspace.getSnapshot().reason;
    const observed4 = await session.runtime.getSnapshot();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "still-editable");
    const observed5 = await editorFiles.read("index.js");
    await session.start();
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      vi.mocked(boot).mock.calls,
    ]).toStrictEqual([
      [],
      true,
      "unsupported-engine",
      {
        kind: "unavailable",
        reason: "unsupported-engine",
      },
      "still-editable",
      [],
    ]);
  });

  it("createNodeSessionOpener の embedded では開いたときに印を読んで消し、起動を始めるときに印を置く", async () => {
    const placed: string[] = [];
    const consumed: string[] = [];
    const boot = vi.fn(async ({ files }: BootOptions) => fakeRuntime(files, 0).runtime);
    const open = createNodeSessionOpener(
      () => Promise.resolve<ProjectLoad<"node">>({ kind: "opened", project, embedId: "c/e" }),
      () => fakeWorkspace().workspace,
      (options) =>
        createNodeSession({
          ...options,
          boot,
          createDatabase: fakeDatabases().createDatabase,
          bridge: fakeBridge().bridge,
        }),
      (key) => {
        consumed.push(key);
        return true;
      },
      { embedded: true, placeReload: (key) => placed.push(key) },
    );

    const load = await open("?project=c/e");
    if (load.kind !== "opened") throw new Error("開けていない");
    const observed1 = [...consumed];
    const observed2 = [...placed];
    const observed3 = load.session.reloadNotice.getSnapshot();

    await load.session.start();
    const observed4 = [...placed];
    await load.session.restart();
    expect([observed1, observed2, observed3, observed4, placed]).toStrictEqual([
      ["node:c/e"],
      [],
      "missing",
      ["node:c/e"],
      ["node:c/e"],
    ]);
  });

  it("止まった書き込みの後、起動し直してから同じファイルへ書いても新しい実行環境と保存先に届く", async () => {
    const { session, runtimes, saves } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("index.js", "stuck");

    await session.restart();

    let resolved = false;
    const writing = editorFiles.write("index.js", "after-restart").then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    await Promise.resolve();

    const observed1 = resolved;
    await writing;
    expect([
      observed1,
      runtimes[1]?.contents.get("index.js"),
      saves.at(-1)?.files["index.js"],
    ]).toStrictEqual([true, "after-restart", "after-restart"]);
  });

  it("待ち書き込みがある起動し直しの後で前の書き込みを決着させても、新しい実行環境へ古い中身が書かれない", async () => {
    const { session, booted, runtimes } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    let finishFirstWrite: () => void = () => undefined;
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishFirstWrite = resolve;
      }),
    );
    void editorFiles.write("index.js", "v1");
    void editorFiles.write("index.js", "v2");

    await session.restart();
    const observed1 = booted[1]?.["index.js"];

    finishFirstWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      vi.mocked(runtimes[1]?.runtime.files.write)?.mock.calls,
      runtimes[1]?.contents.get("index.js"),
    ]).toStrictEqual(["v2", [], "v2"]);
  });

  it("reset の後で前の書き込みを決着させても、初期状態の新しい実行環境へ古い中身が書かれない", async () => {
    const { session, booted, runtimes } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    let finishFirstWrite: () => void = () => undefined;
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishFirstWrite = resolve;
      }),
    );
    void editorFiles.write("index.js", "v1");
    void editorFiles.write("index.js", "v2");

    await session.reset();
    const observed1 = booted[1]?.["index.js"];

    finishFirstWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      vi.mocked(runtimes[1]?.runtime.files.write)?.mock.calls,
      runtimes[1]?.contents.get("index.js"),
    ]).toStrictEqual(["a", [], "a"]);
  });

  it("止まった書き込みの後の起動し直しで、外からの変更がエディタに反映される", async () => {
    const { session, runtimes } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    let editorText = "";
    const doc: EditorDocument = {
      read: () => editorText,
      replace: (next) => {
        editorText = next;
      },
      setEditable: () => undefined,
    };
    const conn = syncFile(editorFiles, "index.js", doc);
    await vi.advanceTimersByTimeAsync(0);
    const observed1 = editorText;

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    editorText = "stuck";
    conn.input("stuck");

    await session.restart();
    runtimes[1]?.change("index.js", "from-shell");
    await vi.advanceTimersByTimeAsync(0);
    conn.close();

    expect([observed1, editorText]).toStrictEqual(["a", "from-shell"]);
  });

  it("起動し直す直前に呼んだ未完了の書き込みが、起動し直し後の実行環境に残る", async () => {
    const { session, booted, runtimes } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("index.js", "in-flight");

    await session.restart();
    expect([booted[1]?.["index.js"], runtimes[1]?.contents.get("index.js")]).toStrictEqual([
      "in-flight",
      "in-flight",
    ]);
  });

  it("起動途中の切り替え直前に同じパスへ 2 回書き込んでも、両方反映される", async () => {
    let editorFiles: NonNullable<
      ReturnType<NodeSession["workspace"]["getSnapshot"]>["editorFiles"]
    >;
    const writes: Promise<void>[] = [];
    let injected = false;
    const { session, runtimes, releaseBoot } = setupEmbedded(
      { kind: "empty" },
      {
        holdBoot: true,
        customizeFake: (fake) => {
          const originalWrite = fake.runtime.files.write;
          fake.runtime.files.write = vi.fn(async (path: string, contents: string) => {
            await originalWrite(path, contents);
            if (!injected && path === "index.js" && contents === "seed") {
              injected = true;
              writes.push(editorFiles.write("index.js", "v1"));
              writes.push(editorFiles.write("index.js", "v2"));
            }
          });
        },
      },
    );
    const ef = session.workspace.getSnapshot().editorFiles;
    if (!ef) throw new Error("editorFiles が無い");
    editorFiles = ef;

    const starting = session.start();
    await editorFiles.write("index.js", "seed");
    releaseBoot(0);
    await starting;
    await Promise.all(writes);

    expect(runtimes[0]?.contents.get("index.js")).toBe("v2");
  });

  it("名前の変更の間の書き込みの失敗は、記事の枠では名前の変更の成功で印が消える", async () => {
    const { session, runtimes } = setupEmbedded();
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    const first = runtimes[0];
    if (!files || !editorFiles || !first) throw new Error("起動していない");
    let finishRename: () => void = () => undefined;
    vi.mocked(first.runtime.files.rename).mockReturnValueOnce(
      new Promise<void>((resolve) => (finishRename = resolve)),
    );
    const renaming = files.rename("dir", "dir2");
    vi.mocked(first.runtime.files.write).mockRejectedValueOnce(new Error("書けない"));
    await expect(editorFiles.write("dir/t.js", "x")).rejects.toThrow("書けない");
    finishRename();
    await renaming;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(session.savePending.getSnapshot()).toBe(false);
  });

  it("止まった書き込みの後に remove して起動し直しても、消したファイルが戻らない", async () => {
    const { session, booted, runtimes } = setupEmbedded();
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("index.js", "stuck");
    await files.remove("index.js");

    await session.restart();
    expect([
      booted[1] && Object.hasOwn(booted[1], "index.js"),
      runtimes[1]?.contents.has("index.js"),
    ]).toStrictEqual([false, false]);
  });

  it("2 回目の起動し直しで、前の起動し直しで捨てた操作が重ならない", async () => {
    const { session, booted, runtimes } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("index.js", "first-stuck");

    await session.restart();
    const observed1 = booted[1]?.["index.js"];

    await editorFiles.write("index.js", "second-clean");
    await session.restart();
    expect([
      observed1,
      booted[2]?.["index.js"],
      runtimes[2]?.contents.get("index.js"),
    ]).toStrictEqual(["first-stuck", "second-clean", "second-clean"]);
  });

  it("読み込み中に名前変更と元のパスへの新規作成があっても、移動先を新しい中身で上書きしない", async () => {
    let finishRename: () => void = () => undefined;
    let releaseRead: () => void = () => undefined;
    let readCount = 0;
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn(
            (from: string, to: string) =>
              new Promise<void>((resolve, reject) => {
                finishRename = () => {
                  const value = fake.contents.get(from);
                  if (value === undefined) {
                    reject(new Error(`ENOENT: ${from}`));
                    return;
                  }
                  fake.contents.delete(from);
                  fake.contents.set(to, value);
                  resolve();
                };
              }),
          );
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            readCount += 1;
            if (readCount === 1) {
              await new Promise<void>((resolve) => {
                releaseRead = resolve;
              });
            }
            return origReadAll(opts);
          });
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    await editorFiles.write("a.js", "old");

    const renaming = files.rename("a.js", "b.js");
    const restarting = session.restart();
    await Promise.resolve();
    finishRename();
    await renaming;
    await editorFiles.write("a.js", "new");
    releaseRead();
    await restarting;
    expect([
      readCount,
      booted[1]?.["b.js"],
      booted[1]?.["a.js"],
      runtimes[1]?.contents.get("b.js"),
      runtimes[1]?.contents.get("a.js"),
    ]).toStrictEqual([2, "old", "new", "old", "new"]);
  });

  it("読み込み中に失敗した rename は重ねず、移動先を消さない", async () => {
    let failRename: (error: Error) => void = () => undefined;
    let releaseRead: () => void = () => undefined;
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                failRename = reject;
              }),
          );
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            await new Promise<void>((resolve) => {
              releaseRead = resolve;
            });
            return origReadAll(opts);
          });
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    await editorFiles.write("a.js", "from-content");
    await editorFiles.write("b.js", "keep-dest");

    const renaming = files.rename("a.js", "b.js");
    const restarting = session.restart();
    await Promise.resolve();
    failRename(new Error("EEXIST"));
    const observed1 = await renaming.then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    releaseRead();
    await restarting;
    expect([
      observed1,
      booted[1]?.["a.js"],
      booted[1]?.["b.js"],
      runtimes[1]?.contents.get("b.js"),
    ]).toStrictEqual([expect.stringContaining("EEXIST"), "from-content", "keep-dest", "keep-dest"]);
  });

  it("読み直しは 1 回で落ち着く", async () => {
    let finishMkdir: () => void = () => undefined;
    const releaseReads: (() => void)[] = [];
    let readCount = 0;
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.createDirectory = vi.fn(
            () =>
              new Promise<void>((resolve) => {
                finishMkdir = resolve;
              }),
          );
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            readCount += 1;
            const snapshot = await origReadAll(opts);
            await new Promise<void>((resolve) => {
              releaseReads.push(resolve);
            });
            return snapshot;
          });
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");

    const creating = files.createDirectory("dir1");
    const restarting = session.restart();
    await Promise.resolve();
    finishMkdir();
    await creating;
    releaseReads[0]?.();
    await vi.advanceTimersByTimeAsync(0);

    await editorFiles.write("dir2/c.js", "after-retry");
    releaseReads[1]?.();
    await restarting;
    expect([
      readCount,
      booted[1]?.["dir2/c.js"],
      runtimes[1]?.contents.get("dir2/c.js"),
    ]).toStrictEqual([2, "after-retry", "after-retry"]);
  });

  it("起動し直しの読み込み中に書き終え、2 回目の起動が失敗しても書き換えが保存される", async () => {
    let releaseRead: () => void = () => undefined;
    const { session, boot, saves } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            const snapshot = await origReadAll(opts);
            await new Promise<void>((resolve) => {
              releaseRead = resolve;
            });
            return snapshot;
          });
        },
      },
    );
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    boot.mockRejectedValueOnce(new BootError("failed"));
    const restarting = session.restart();
    await Promise.resolve();
    await editorFiles.write("index.js", "during-read");
    releaseRead();
    await restarting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([
      session.bootFailed.getSnapshot(),
      saves.at(-1)?.files["index.js"],
      session.savePending.getSnapshot(),
    ]).toStrictEqual([true, "during-read", false]);
  });

  it("起動し直しの読み込み中に書き込みが未完了のまま 2 回目の起動が終わっても、書き換えが保存される", async () => {
    let releaseRead: () => void = () => undefined;
    const { session, runtimes, saves } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            const snapshot = await origReadAll(opts);
            await new Promise<void>((resolve) => {
              releaseRead = resolve;
            });
            return snapshot;
          });
        },
      },
    );
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("index.js", "unfinished-during-read");
    releaseRead();
    await restarting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([saves.at(-1)?.files["index.js"], session.savePending.getSnapshot()]).toStrictEqual([
      "unfinished-during-read",
      false,
    ]);
  });

  it("起動し直しの読み込みに失敗したとき、エディタの中身も残っていたファイルへ同期される", async () => {
    const { session, runtimes } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    let editorText = "";
    const doc: EditorDocument = {
      read: () => editorText,
      replace: (next) => {
        editorText = next;
      },
      setEditable: () => undefined,
    };
    const conn = syncFile(editorFiles, "index.js", doc);
    await vi.advanceTimersByTimeAsync(0);

    editorText = "saved-v1";
    conn.input("saved-v1");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

    editorText = "unsaved-v2";
    conn.input("unsaved-v2");
    await vi.advanceTimersByTimeAsync(0);

    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    vi.mocked(first.runtime.files.readAll).mockRejectedValueOnce(new Error("read failed"));

    await session.restart();
    await vi.advanceTimersByTimeAsync(0);
    conn.close();
    expect([session.restartWarning.getSnapshot(), editorText]).toStrictEqual([
      "read-failed",
      "saved-v1",
    ]);
  });

  it("編集なしの起動し直しと .env だけの編集の起動し直しでは、storage.save が増えない", async () => {
    const { session, workspace } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    await session.restart();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const observed1 = vi.mocked(workspace.save).mock.calls.slice();

    let releaseRead: () => void = () => undefined;
    const { session: session2, workspace: workspace2 } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            const snapshot = await origReadAll(opts);
            await new Promise<void>((resolve) => {
              releaseRead = resolve;
            });
            return snapshot;
          });
        },
      },
    );
    await session2.start();
    const ef2 = session2.workspace.getSnapshot().editorFiles;
    if (!ef2) throw new Error("editorFiles が無い");

    const restarting = session2.restart();
    await Promise.resolve();
    await ef2.write(".env", "SECRET=1");
    releaseRead();
    await restarting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

    expect([observed1, vi.mocked(workspace2.save).mock.calls]).toStrictEqual([[], []]);
  });

  it("読み込みに失敗した起動し直しで、残っている中身を保存し read-failed の案内を出す", async () => {
    let rejectRead: (error: Error) => void = () => undefined;
    const { session, saves } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.readAll = vi.fn(
            () =>
              new Promise<readonly FileContents[]>((_, reject) => {
                rejectRead = reject;
              }),
          );
        },
      },
    );
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const restarting = session.restart();
    await Promise.resolve();
    await editorFiles.write("index.js", "kept-on-read-failure");
    rejectRead(new Error("read failed"));
    await restarting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([session.restartWarning.getSnapshot(), saves.at(-1)?.files["index.js"]]).toStrictEqual([
      "read-failed",
      "kept-on-read-failure",
    ]);
  });

  it("保存の上限を超えている間の起動し直しでは、saveNow で前のレコードを上書きしない", async () => {
    let releaseRead: () => void = () => undefined;
    let shouldOverLimit = false;
    const { session, saves } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(
            async (opts: ReadAllOptions): Promise<readonly FileContents[]> => {
              if (!shouldOverLimit) return origReadAll(opts);
              await new Promise<void>((resolve) => {
                releaseRead = resolve;
              });
              return [
                { path: "index.js", kind: "file", size: 5, text: "small" },
                { path: "package.json", kind: "file", size: 2, text: "{}" },
                { path: "big.bin", kind: "file", size: SAVE_LIMIT.bytes + 1, text: null },
              ];
            },
          );
        },
      },
    );
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    await editorFiles.write("index.js", "small");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const observed1 = saves.length;
    const observed2 = saves[0]?.files["index.js"];

    shouldOverLimit = true;
    const restarting = session.restart();
    await Promise.resolve();
    await editorFiles.write("index.js", "edited-while-over-limit");
    releaseRead();
    await restarting;
    expect([
      observed1,
      observed2,
      session.overLimit.getSnapshot(),
      saves.length,
      saves[0]?.files["index.js"],
    ]).toStrictEqual([1, "small", true, 1, "small"]);
  });

  it("起動の前の reset で sqlResets の通知時に editorFiles.read が初期ファイルを返す", async () => {
    const { session } = setupEmbedded();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "before-reset");

    let readAtReset: Promise<string> | undefined;
    const unsubscribe = session.sqlResets.subscribe(() => {
      readAtReset = editorFiles.read("index.js");
    });
    await session.reset();
    unsubscribe();
    expect([readAtReset !== undefined, await readAtReset]).toStrictEqual([true, "a"]);
  });

  it("起動した後の reset で sqlResets の通知時に editorFiles.read が初期ファイルを返す", async () => {
    let releaseDispose: () => void = () => undefined;
    const { session } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.dispose = vi.fn(
            () =>
              new Promise<void>((resolve) => {
                releaseDispose = resolve;
              }),
          );
        },
      },
    );
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "after-boot-edited");

    let readAtReset: Promise<string> | undefined;
    let bumpedBeforeDispose = false;
    const unsubscribe = session.sqlResets.subscribe(() => {
      bumpedBeforeDispose = true;
      readAtReset = editorFiles.read("index.js");
    });

    const resetting = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    expect([bumpedBeforeDispose, await readAtReset]).toStrictEqual([true, "a"]);

    releaseDispose();
    await resetting;
    unsubscribe();
  });

  it("対応の判定が動かせないを返した後の「初期の状態に戻す」は、boot を呼ばずに表と DB を初期に戻す", async () => {
    const { session, boot, databases, workspace } = setupEmbedded(
      { kind: "saved", record: savedRecord },
      {
        database: true,
        checkSupport: async () => ({ supported: false, reason: "unsupported-engine" }),
      },
    );
    await Promise.resolve();
    await Promise.resolve();
    const observed1 = session.bootFailed.getSnapshot();

    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    await editorFiles.write("index.js", "modified");

    await session.reset();
    expect([
      observed1,
      vi.mocked(boot).mock.calls,
      vi.mocked(workspace.clear).mock.calls.length,
      vi.mocked(databases.clears[0])?.mock.calls.length,
      await editorFiles.read("index.js"),
      session.bootFailed.getSnapshot(),
      session.workspace.getSnapshot().reason,
    ]).toStrictEqual([true, [], 1, 1, "a", true, "unsupported-engine"]);
  });

  it("反映に失敗した後の破棄が終わる前でも、bootFailed と失敗の理由を先に立てる", async () => {
    let releaseDispose: () => void = () => undefined;
    const { session, releaseBoot } = setupEmbedded(
      { kind: "empty" },
      {
        holdBoot: true,
        customizeFake: (fake) => {
          fake.runtime.files.write = vi.fn(async () => {
            throw new Error("write failed");
          });
          fake.runtime.dispose = vi.fn(
            () =>
              new Promise<void>((resolve) => {
                releaseDispose = resolve;
              }),
          );
        },
      },
    );
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const starting = session.start();
    await editorFiles.write("index.js", "must-keep");
    releaseBoot(0);
    await vi.advanceTimersByTimeAsync(0);

    const observed1 = session.bootFailed.getSnapshot();
    const observed2 = session.workspace.getSnapshot().reason;

    releaseDispose();
    expect([observed1, observed2, await starting]).toStrictEqual([
      true,
      "failed",
      { kind: "unavailable", reason: "failed" },
    ]);
  });

  it("起動に失敗したとき、ためていた端末の入力は次の起動し直しのシェルへ送られない", async () => {
    const { session, boot, runtimes } = setupEmbedded();
    boot.mockRejectedValueOnce(new BootError("failed"));

    session.workspace.getSnapshot().terminal.write("echo before-fail\r");
    await session.runtime.getSnapshot();
    const observed1 = session.bootFailed.getSnapshot();

    await session.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      runtimes.length,
      vi.mocked(runtimes[0]?.handles[0]?.write)?.mock.calls,
    ]).toStrictEqual([true, 1, []]);
  });

  it("起動に失敗した後の「初期の状態に戻す」は boot を呼ばずにコード、保存、DB を戻し、起動し直すで再起動できる", async () => {
    const { session, boot, booted, databases, workspace } = setupEmbedded(
      { kind: "empty" },
      { database: true },
    );
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    boot.mockRejectedValueOnce(new BootError("failed"));
    await session.start();
    const observed1 = session.bootFailed.getSnapshot();
    const observed2 = vi.mocked(boot).mock.calls.length;

    await editorFiles.write("index.js", "edited-after-fail");
    session.setSqlQuery("select 99;");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);

    await session.reset();

    const observed3 = vi.mocked(boot).mock.calls.length;
    const observed4 = vi.mocked(workspace.clear).mock.calls.length;
    const observed5 = vi.mocked(databases.clears[0])?.mock.calls.length;
    const observed6 = await editorFiles.read("index.js");
    const observed7 = session.sqlQuery.getSnapshot();
    const observed8 = session.bootFailed.getSnapshot();

    await session.start();
    const observed9 = vi.mocked(boot).mock.calls.length;

    await session.restart();
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      observed7,
      observed8,
      observed9,
      vi.mocked(boot).mock.calls.length,
      booted.at(-1)?.["index.js"],
      session.bootFailed.getSnapshot(),
    ]).toStrictEqual([true, 1, 1, 1, 1, "a", SQL_PANE_QUERY, true, 1, 2, "a", false]);
  });

  it("起動の前の「初期の状態に戻す」の消去中に start() を呼んでも起動せず、戻し終えてから start() すると起動する", async () => {
    let releaseClear: () => void = () => undefined;
    const { session, boot, workspace } = setupEmbedded();
    workspace.clear.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          releaseClear = () => resolve(undefined);
        }),
    );

    const resetting = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    await session.start();
    const observed1 = vi.mocked(boot).mock.calls.slice();

    releaseClear();
    await resetting;
    const observed2 = vi.mocked(boot).mock.calls.slice();
    const observed3 = session.startup.getSnapshot();

    await session.start();
    expect([observed1, observed2, observed3, vi.mocked(boot).mock.calls.length]).toStrictEqual([
      [],
      [],
      { kind: "idle" },
      1,
    ]);
  });

  it("起動の前の「初期の状態に戻す」の処理中に「実行」を押しても起動せず、戻し終えてからもう一度押すと起動して実行する", async () => {
    let releaseClear: () => void = () => undefined;
    const { session, boot, workspace, runtimes } = setupEmbedded();
    workspace.clear.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          releaseClear = () => resolve(undefined);
        }),
    );

    const resetting = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    await session.run();
    const observed1 = vi.mocked(boot).mock.calls.slice();

    releaseClear();
    await resetting;
    const observed2 = vi.mocked(boot).mock.calls.slice();
    const observed3 = session.startup.getSnapshot();

    await session.run();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      observed2,
      observed3,
      vi.mocked(boot).mock.calls.length,
      session.startup.getSnapshot(),
      runtimes[0]?.calls.filter((call) => call.startsWith("node ")),
    ]).toStrictEqual([
      [],
      [],
      { kind: "idle" },
      1,
      { kind: "started" },
      ["node auth.js (認可サーバー)", "node client.js (クライアント)"],
    ]);
  });

  it("「初期の状態に戻す」の処理中の端末入力は起動せず捨てられ、戻し終えてから入力すると起動して新しい入力だけを送る", async () => {
    let releaseClear: () => void = () => undefined;
    const { session, boot, workspace, runtimes } = setupEmbedded();
    workspace.clear.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          releaseClear = () => resolve(undefined);
        }),
    );

    const resetting = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    session.workspace.getSnapshot().terminal.write("echo dropped\r");
    const observed1 = vi.mocked(boot).mock.calls.slice();

    releaseClear();
    await resetting;
    const observed2 = vi.mocked(boot).mock.calls.slice();

    session.workspace.getSnapshot().terminal.write("echo after-reset\r");
    await session.runtime.getSnapshot();
    await vi.advanceTimersByTimeAsync(0);
    const observed3 = vi.mocked(boot).mock.calls.length;
    const observed4 = vi.mocked(runtimes[0]?.handles[0]?.write)?.mock.calls.length;
    const observed5 = vi.mocked(runtimes[0]?.handles[0]?.write)?.mock.calls.slice();

    let releaseDispose: () => void = () => undefined;
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");
    vi.mocked(first.runtime.dispose).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseDispose = resolve;
        }),
    );
    const secondReset = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    session.workspace.getSnapshot().terminal.write("echo dropped-during-dispose\r");
    releaseDispose();
    await secondReset;
    await vi.advanceTimersByTimeAsync(0);

    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      vi.mocked(runtimes[1]?.handles[0]?.write)?.mock.calls,
    ]).toStrictEqual([[], [], 1, 1, expect.arrayContaining([["echo after-reset\r"]]), []]);
  });

  it("起動し直すときに前の実行環境の破棄が終わらなくても 5 秒で次の起動へ進み、編集中のコードを残し、後から破棄が終わるか失敗しても影響しない", async () => {
    let rejectFirstDispose: (error: Error) => void = () => undefined;
    let resolveSecondDispose: () => void = () => undefined;
    const { session, boot, booted, runtimes, saves } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt === 1) {
            fake.runtime.dispose = vi.fn(
              () =>
                new Promise<void>((_, reject) => {
                  rejectFirstDispose = reject;
                }),
            );
          } else if (attempt === 2) {
            fake.runtime.dispose = vi.fn(
              () =>
                new Promise<void>((resolve) => {
                  resolveSecondDispose = resolve;
                }),
            );
          }
        },
      },
    );
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    await editorFiles.write("index.js", "keep-during-hang");
    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(DISPOSE_TIMEOUT_MS - 1);
    const observed1 = vi.mocked(boot).mock.calls.length;

    let settled = false;
    void restarting.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(1);
    const observed2 = settled;
    await restarting;

    const observed3 = vi.mocked(boot).mock.calls.length;
    const observed4 = booted[1]?.["index.js"];
    const observed5 = runtimes[1]?.contents.get("index.js");
    const observed6 = session.bootFailed.getSnapshot();

    const startupBeforeReject = session.startup.getSnapshot();
    const workspaceBeforeReject = session.workspace.getSnapshot();
    const savePendingBeforeReject = session.savePending.getSnapshot();
    rejectFirstDispose(new Error("late dispose error"));
    await vi.advanceTimersByTimeAsync(0);
    const observed7 = session.bootFailed.getSnapshot();
    const observed8 = session.startup.getSnapshot();
    const observed9 = Object.is(session.workspace.getSnapshot(), workspaceBeforeReject);
    const observed10 = session.savePending.getSnapshot();

    await editorFiles.write("index.js", "after-late-error");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const observed11 = runtimes[1]?.contents.get("index.js");
    const observed12 = saves.at(-1)?.files["index.js"];

    const secondRestart = session.restart();
    await vi.advanceTimersByTimeAsync(DISPOSE_TIMEOUT_MS);
    await secondRestart;
    const observed13 = vi.mocked(boot).mock.calls.length;

    const startupBeforeResolve = session.startup.getSnapshot();
    const workspaceBeforeResolve = session.workspace.getSnapshot();
    const savePendingBeforeResolve = session.savePending.getSnapshot();
    resolveSecondDispose();
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      observed7,
      observed8,
      observed9,
      observed10,
      observed11,
      observed12,
      observed13,
      session.bootFailed.getSnapshot(),
      session.startup.getSnapshot(),
      Object.is(session.workspace.getSnapshot(), workspaceBeforeResolve),
      session.savePending.getSnapshot(),
      runtimes[2]?.contents.get("index.js"),
    ]).toStrictEqual([
      1,
      true,
      2,
      "keep-during-hang",
      "keep-during-hang",
      false,
      false,
      startupBeforeReject,
      true,
      savePendingBeforeReject,
      "after-late-error",
      "after-late-error",
      3,
      false,
      startupBeforeResolve,
      true,
      savePendingBeforeResolve,
      "after-late-error",
    ]);
  });

  it("反映に失敗した後の破棄が終わらなくても 5 秒で失敗が決着し、編集中のコードを残して起動し直せる", async () => {
    let rejectDispose: (error: Error) => void = () => undefined;
    const { session, boot, booted, runtimes, releaseBoot } = setupEmbedded(
      { kind: "empty" },
      {
        holdBoot: true,
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.write = vi.fn(async () => {
            throw new Error("write failed");
          });
          fake.runtime.dispose = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                rejectDispose = reject;
              }),
          );
        },
      },
    );
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");

    const starting = session.start();
    await editorFiles.write("index.js", "keep-after-flush-fail");
    releaseBoot(0);
    await vi.advanceTimersByTimeAsync(0);

    const observed1 = session.bootFailed.getSnapshot();
    const observed2 = session.workspace.getSnapshot().reason;

    let settled = false;
    void starting.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(DISPOSE_TIMEOUT_MS);
    const observed3 = settled;
    const observed4 = await starting;

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(0);
    releaseBoot(1);
    await restarting;

    const observed5 = vi.mocked(boot).mock.calls.length;
    const observed6 = booted[1]?.["index.js"];
    const observed7 = runtimes[1]?.contents.get("index.js");
    const observed8 = session.bootFailed.getSnapshot();

    rejectDispose(new Error("late dispose fail"));
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      observed7,
      observed8,
      session.bootFailed.getSnapshot(),
    ]).toStrictEqual([
      true,
      "failed",
      true,
      { kind: "unavailable", reason: "failed" },
      2,
      "keep-after-flush-fail",
      "keep-after-flush-fail",
      false,
      false,
    ]);
  });

  it("初期の状態に戻すときに前の実行環境の破棄が終わらなくても 5 秒で次の起動へ進む", async () => {
    const { session, boot, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.dispose = vi.fn(() => new Promise<void>(() => undefined));
        },
      },
    );
    await session.start();

    let settled = false;
    const resetting = session.reset().then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(DISPOSE_TIMEOUT_MS - 1);
    const observed1 = settled;
    const observed2 = vi.mocked(boot).mock.calls.length;

    await vi.advanceTimersByTimeAsync(1);
    const observed3 = settled;
    await resetting;
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      observed2,
      observed3,
      vi.mocked(boot).mock.calls.length,
      session.startup.getSnapshot(),
      runtimes[1]?.contents.get("index.js"),
    ]).toStrictEqual([false, 1, true, 2, { kind: "waiting-run" }, "a"]);
  });

  const attachRealRename = (fake: Fake) => {
    fake.runtime.files.rename = vi.fn(async (from: string, to: string) => {
      const moved: [string, string][] = [];
      for (const [key, value] of fake.contents.entries()) {
        if (key === from || key.startsWith(`${from}/`)) {
          const next = key === from ? to : `${to}${key.slice(from.length)}`;
          moved.push([next, value]);
          fake.contents.delete(key);
        }
      }
      for (const [next, value] of moved) fake.contents.set(next, value);
    });
  };

  it("T1: 未完了の書き込みの後にディレクトリの名前を変えて起動し直しても、同じディレクトリのほかのファイルが消えない", async () => {
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "old/x.js": "orig-x", "old/y.js": "keep-y" }),
        customizeFake: (fake, attempt) => {
          if (attempt === 1) attachRealRename(fake);
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("old/x.js", "new-x");
    await files.rename("old", "new");

    await session.restart();
    expect([
      booted[1]?.["new/x.js"],
      booted[1]?.["new/y.js"],
      booted[1] && Object.hasOwn(booted[1], "old/x.js"),
    ]).toStrictEqual(["new-x", "keep-y", false]);
  });

  it("T2: 未完了の書き込みの後に a→b を完了したら、c→a を断り、起動し直しても両方の中身が残る", async () => {
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "orig-a", "c.js": "orig-c" }),
        customizeFake: (fake, attempt) => {
          if (attempt === 1) attachRealRename(fake);
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("a.js", "pending-a");
    await files.rename("a.js", "b.js");
    const observed1 = await files.rename("c.js", "a.js").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    await session.restart();
    expect([
      observed1,
      booted[1]?.["b.js"],
      booted[1]?.["c.js"],
      booted[1] && Object.hasOwn(booted[1], "a.js"),
    ]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      "pending-a",
      "orig-c",
      false,
    ]);
  });

  it("T3: 未完了の書き込みの後に a を消したら、b→a を断り、起動し直しても b のファイルが残る", async () => {
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a/x.js": "orig-a", "b/y.js": "from-b" }),
        customizeFake: (fake, attempt) => {
          if (attempt === 1) attachRealRename(fake);
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("a/x.js", "pending-a");
    await files.remove("a");
    const observed1 = await files.rename("b", "a").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    await session.restart();
    expect([
      observed1,
      booted[1]?.["b/y.js"],
      booted[1] && Object.hasOwn(booted[1], "a/y.js"),
      booted[1] && Object.hasOwn(booted[1], "a/x.js"),
    ]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      "from-b",
      false,
      false,
    ]);
  });

  it("T4: 未完了の書き込みの後に old→new へ改名したら、old の作り直しを断り、起動し直しても入力が new に残る", async () => {
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "old/x.js": "orig-x" }),
        customizeFake: (fake, attempt) => {
          if (attempt === 1) attachRealRename(fake);
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("old/x.js", "pending-x");
    await files.rename("old", "new");
    const observed1 = await files.createDirectory("old").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    await session.restart();
    expect([
      observed1,
      booted[1]?.["new/x.js"],
      booted[1] && Object.hasOwn(booted[1], "old/x.js"),
    ]).toStrictEqual([expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE), "pending-x", false]);
  });

  it("T5: 未完了の書き込みの後に改名先を端末が書き換えて起動し直しても、エディタの入力を残す", async () => {
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "orig-a" }),
        customizeFake: (fake, attempt) => {
          if (attempt === 1) attachRealRename(fake);
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("a.js", "editor-input");
    await files.rename("a.js", "b.js");
    first.contents.set("b.js", "terminal-output");

    await session.restart();

    expect(booted[1]?.["b.js"]).toBe("editor-input");
  });

  it("T6: lib/x への書き込みが未完了のまま lib を消してファイル lib を作り起動し直しても、例外にならず保存も続く", async () => {
    const { session, booted, runtimes, saves } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "lib/x.js": "orig-x" }),
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void editorFiles.write("lib/x.js", "pending-x");
    await files.remove("lib");
    await editorFiles.write("lib", "now-file");

    const observed1 = await session.restart();

    const observed2 = booted[1]?.["lib"];
    const observed3 = booted[1] && Object.hasOwn(booted[1], "lib/x.js");

    await editorFiles.write("index.js", "saved-after-restart");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([observed1, observed2, observed3, saves.at(-1)?.files["index.js"]]).toStrictEqual([
      undefined,
      "now-file",
      false,
      "saved-after-restart",
    ]);
  });

  it("T7: 外部でパスの祖先をファイルにした表へ未完了の rename と write を重ねても例外にならない", async () => {
    const { session, booted, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "src.js": "src-body" }),
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    first.contents.set("dir", "external-file");
    vi.mocked(first.runtime.files.rename).mockReturnValueOnce(new Promise(() => undefined));
    vi.mocked(first.runtime.files.write).mockReturnValueOnce(new Promise(() => undefined));
    void files.rename("src.js", "dir/moved.js");
    void editorFiles.write("dir/child.js", "child-body");

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    expect([
      await restarting,
      booted[1]?.["dir"],
      booted[1]?.["src.js"],
      booted[1] && Object.hasOwn(booted[1], "dir/moved.js"),
      booted[1] && Object.hasOwn(booted[1], "dir/child.js"),
    ]).toStrictEqual([undefined, "external-file", "src-body", false, false]);
  });

  it("T8: 重ねる処理が失敗しても、前の実行環境の保存監視が付け直され後の編集が保存される", async () => {
    const { workspace, saves } = fakeWorkspace();
    const recordSaver = createRecordSaver({
      storage: workspace,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: project.version,
      now: () => 9,
    });
    const runtimeFake = fakeRuntime({ "index.js": "initial", "package.json": "{}" }, 0);
    const draft = createDraftFiles({ "index.js": "initial", "package.json": "{}" });
    const instance = fakeInstance({ runtime: runtimeFake.runtime, touched: true });
    const state = fakeSessionState({
      project,
      embedded: true,
      recordSaver,
      draft,
      current: instance,
      bootFiles: { "index.js": "initial", "package.json": "{}" },
      visitorActed: true,
      replayEdits: () => {
        throw new Error("injected replay failure");
      },
    });
    const workspaceFiles = createWorkspaceFiles(
      forVisitor(state, instance, runtimeFake.runtime.files),
    );
    state.workspaceFiles = workspaceFiles;
    attachSaveWatch(state, instance, runtimeFake.runtime.files);
    const runtimeStore = createStore<Promise<RuntimeResult>>(
      Promise.resolve({
        kind: "running",
        runtime: runtimeFake.runtime,
        editorFiles: workspaceFiles.editorFiles,
        log: instance.log.log,
        terminal: instance.log.terminal,
      }),
    );

    const observed1 = await restartWithWorkdir(state, runtimeStore).then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    await workspaceFiles.editorFiles.write("index.js", "after-replay-error");
    runtimeFake.change("index.js", "after-replay-error");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([observed1, saves.at(-1)?.files["index.js"], state.busy.getSnapshot()]).toStrictEqual([
      expect.stringContaining("injected replay failure"),
      "after-replay-error",
      false,
    ]);
  });

  it("T9: 読み中に mkdir や rename があり 2 回目の読み込みが 5 秒を超えたら、1 回目の内容と操作を新しい実行環境と保存に入れ、read-failed の案内を出さない", async () => {
    let finishRename: () => void = () => undefined;
    let finishMkdir: () => void = () => undefined;
    let releaseFirstRead: () => void = () => undefined;
    let readCount = 0;
    const { session, booted, runtimes, saves } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn(
            (from: string, to: string) =>
              new Promise<void>((resolve) => {
                finishRename = () => {
                  const value = fake.contents.get(from);
                  if (value !== undefined) {
                    fake.contents.delete(from);
                    fake.contents.set(to, value);
                  }
                  resolve();
                };
              }),
          );
          fake.runtime.files.createDirectory = vi.fn(
            () =>
              new Promise<void>((resolve) => {
                finishMkdir = resolve;
              }),
          );
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            readCount += 1;
            if (readCount === 1) {
              const snapshot = await origReadAll(opts);
              await new Promise<void>((resolve) => {
                releaseFirstRead = resolve;
              });
              return snapshot;
            }
            return new Promise<readonly FileContents[]>(() => undefined);
          });
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");
    await editorFiles.write("index.js", "before-restart");

    const renaming = files.rename("index.js", "renamed.js");
    const creating = files.createDirectory("extra");
    const restarting = session.restart();
    await Promise.resolve();
    finishRename();
    await renaming;
    finishMkdir();
    await creating;
    await editorFiles.write("extra/note.js", "during-first-read");
    releaseFirstRead();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([
      readCount,
      session.restartWarning.getSnapshot(),
      booted[1]?.["renamed.js"],
      booted[1]?.["extra/note.js"],
      runtimes[1]?.contents.get("renamed.js"),
      saves.at(-1)?.files["renamed.js"],
      saves.at(-1)?.files["extra/note.js"],
    ]).toStrictEqual([
      2,
      undefined,
      "before-restart",
      "during-first-read",
      "before-restart",
      "before-restart",
      "during-first-read",
    ]);
  });

  it("読み直しが合計 5 秒の上限を超えたときは打ち切り、最後に成功した読み込みへ操作を重ね、read-failed の案内を出さない", async () => {
    let finishMkdir: () => void = () => undefined;
    const releaseReads: (() => void)[] = [];
    let readCount = 0;
    const { session, booted } = setupEmbedded(
      { kind: "empty" },
      {
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.createDirectory = vi.fn(
            () =>
              new Promise<void>((resolve) => {
                finishMkdir = resolve;
              }),
          );
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            readCount += 1;
            const snapshot = await origReadAll(opts);
            await new Promise<void>((resolve) => {
              releaseReads.push(resolve);
            });
            return snapshot;
          });
        },
      },
    );
    await session.start();
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");

    const creating = files.createDirectory("d1");
    let settled = false;
    const restarting = session.restart().then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(2_000);
    finishMkdir();
    await creating;
    releaseReads[0]?.();
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(2_000);
    await editorFiles.write("d2/a.js", "v2");

    await vi.advanceTimersByTimeAsync(999);
    const observed1 = settled;
    await vi.advanceTimersByTimeAsync(1);
    await restarting;
    expect([
      observed1,
      settled,
      readCount,
      session.restartWarning.getSnapshot(),
      booted[1]?.["d2/a.js"],
    ]).toStrictEqual([false, true, 2, undefined, "v2"]);
  });

  it("T10: rename、remove、mkdir が未完了のまま起動し直しても Promise が解決し、後から失敗しても未処理の拒否にならない", async () => {
    let rejectRename: (error: Error) => void = () => undefined;
    let rejectRemove: (error: Error) => void = () => undefined;
    let rejectMkdir: (error: Error) => void = () => undefined;
    const { session, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "a", "c.js": "c" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                rejectRename = reject;
              }),
          );
          fake.runtime.files.remove = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                rejectRemove = reject;
              }),
          );
          fake.runtime.files.createDirectory = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                rejectMkdir = reject;
              }),
          );
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");
    if (!runtimes[0]) throw new Error("起動していない");

    let renameSettled = false;
    let removeSettled = false;
    let mkdirSettled = false;
    const pRename = files.rename("a.js", "b.js").then(() => {
      renameSettled = true;
    });
    const pRemove = files.remove("c.js").then(() => {
      removeSettled = true;
    });
    const pMkdir = files.createDirectory("newdir").then(() => {
      mkdirSettled = true;
    });

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    await vi.advanceTimersByTimeAsync(0);

    expect({ renameSettled, removeSettled, mkdirSettled }).toStrictEqual({
      renameSettled: true,
      removeSettled: true,
      mkdirSettled: true,
    });
    await Promise.all([pRename, pRemove, pMkdir]);

    rejectRename(new Error("late rename"));
    rejectRemove(new Error("late remove"));
    rejectMkdir(new Error("late mkdir"));
    await vi.advanceTimersByTimeAsync(0);
  });

  it("T10: rename、remove、mkdir が未完了のまま初期の状態に戻しても Promise が解決し、後から失敗しても未処理の拒否にならない", async () => {
    let rejectRename: (error: Error) => void = () => undefined;
    let rejectRemove: (error: Error) => void = () => undefined;
    let rejectMkdir: (error: Error) => void = () => undefined;
    const { session, runtimes } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "a", "c.js": "c" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                rejectRename = reject;
              }),
          );
          fake.runtime.files.remove = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                rejectRemove = reject;
              }),
          );
          fake.runtime.files.createDirectory = vi.fn(
            () =>
              new Promise<void>((_, reject) => {
                rejectMkdir = reject;
              }),
          );
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");
    if (!runtimes[0]) throw new Error("起動していない");

    let renameSettled = false;
    let removeSettled = false;
    let mkdirSettled = false;
    const pRename = files.rename("a.js", "b.js").then(() => {
      renameSettled = true;
    });
    const pRemove = files.remove("c.js").then(() => {
      removeSettled = true;
    });
    const pMkdir = files.createDirectory("newdir").then(() => {
      mkdirSettled = true;
    });

    await session.reset();
    await vi.advanceTimersByTimeAsync(0);

    expect({ renameSettled, removeSettled, mkdirSettled }).toStrictEqual({
      renameSettled: true,
      removeSettled: true,
      mkdirSettled: true,
    });
    await Promise.all([pRename, pRemove, pMkdir]);

    rejectRename(new Error("late reset rename"));
    rejectRemove(new Error("late reset remove"));
    rejectMkdir(new Error("late reset mkdir"));
    await vi.advanceTimersByTimeAsync(0);
  });

  it("T11: DB 有りの枠で破棄が終わらない起動し直しと初期の状態に戻すで前の node のつなぎを外し、DB 消去失敗時は登録し直す", async () => {
    const events: string[] = [];
    const { session, databases } = setupEmbedded(
      { kind: "empty" },
      {
        database: true,
        bridgeEvents: events,
        customizeFake: (fake, attempt) => {
          if (attempt <= 2) {
            fake.runtime.dispose = vi.fn(() => new Promise<void>(() => undefined));
          }
        },
      },
    );
    await session.start();
    const observed1 = events.includes("register node");

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(0);
    const observed2 = events.filter((e) => e === "unregister node").length;
    await vi.advanceTimersByTimeAsync(DISPOSE_TIMEOUT_MS);
    await restarting;

    databases.clears[0]?.mockImplementationOnce(async () => {
      events.push("clear-fail");
      throw new Error("clear failed");
    });
    const eventsBeforeFail = events.length;
    const observed3 = await session.reset().then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed4 = events.slice(eventsBeforeFail);

    const eventsBeforeReset = events.length;
    const resetting = session.reset();
    await vi.advanceTimersByTimeAsync(0);
    const resetSlice = events.slice(eventsBeforeReset);
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      resetSlice.indexOf("unregister node") >= 0,
      resetSlice.indexOf("unregister node") < resetSlice.indexOf("clear"),
    ]).toStrictEqual([
      true,
      1,
      expect.stringContaining("clear failed"),
      ["unregister node", "clear-fail", "register node"],
      true,
      true,
    ]);
    await vi.advanceTimersByTimeAsync(DISPOSE_TIMEOUT_MS);
    await resetting;
  });

  it("T12: 保存上限を超過した状態で起動し、途中で大きいファイルを消して 500 ms 以内に切り替わったとき、実際に読んで保存する", async () => {
    const excessFiles: Record<string, string> = { "index.js": "small", "package.json": "{}" };
    for (let i = 0; i < SAVE_LIMIT.files; i++) {
      excessFiles[`extra/f${i}.txt`] = "x";
    }
    const { session, saves, releaseBoot } = setupEmbedded(
      { kind: "saved", record: { files: { "index.js": "prev" }, version: "v1", savedAt: 1 } },
      { holdBoot: true },
    );
    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");

    for (const [path, text] of Object.entries(excessFiles)) {
      if (path === "index.js" || path === "package.json") continue;
      await editorFiles.write(path, text);
    }
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    const observed1 = session.overLimit.getSnapshot();

    const starting = session.start();
    await files.remove("extra");
    await editorFiles.write("index.js", "under-limit-now");
    await vi.advanceTimersByTimeAsync(100);
    releaseBoot(0);
    await starting;
    await vi.advanceTimersByTimeAsync(0);
    expect([
      observed1,
      session.overLimit.getSnapshot(),
      session.savePending.getSnapshot(),
      saves.at(-1)?.files["index.js"],
    ]).toStrictEqual([true, false, false, "under-limit-now"]);
  });

  it("T13: 前の世代の遅い read が起動し直し後に決着してもエディタは新しい中身のまま保ち、最初の読みが世代をまたいでも入力可になる", async () => {
    let resolveStaleRead: (text: string) => void = () => undefined;
    let resolveFirstRead: (text: string) => void = () => undefined;
    const { session, runtimes } = setupEmbedded();
    await session.start();
    const editorFiles = session.workspace.getSnapshot().editorFiles;
    if (!editorFiles) throw new Error("editorFiles が無い");
    const first = runtimes[0];
    if (!first) throw new Error("起動していない");

    let editorText = "";
    const doc: EditorDocument = {
      read: () => editorText,
      replace: (next) => {
        editorText = next;
      },
      setEditable: vi.fn(),
    };
    const conn = syncFile(editorFiles, "index.js", doc);
    await vi.advanceTimersByTimeAsync(0);
    const observed1 = editorText;

    vi.mocked(first.runtime.files.read).mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveStaleRead = resolve;
        }),
    );
    first.change("index.js", "fresh-after-restart");

    let secondText = "";
    const doc2: EditorDocument = {
      read: () => secondText,
      replace: (next) => {
        secondText = next;
      },
      setEditable: vi.fn(),
    };
    vi.mocked(first.runtime.files.read).mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveFirstRead = resolve;
        }),
    );
    const conn2 = syncFile(editorFiles, "index.js", doc2);
    const observed2 = vi.mocked(doc2.setEditable).mock.calls.slice();

    await session.restart();
    resolveStaleRead("stale-from-old-gen");
    resolveFirstRead("stale-first-read");
    await vi.advanceTimersByTimeAsync(0);
    conn.close();
    conn2.close();
    expect([
      observed1,
      observed2,
      editorText,
      secondText,
      vi.mocked(doc2.setEditable).mock.calls,
    ]).toStrictEqual([
      "a",
      [],
      "fresh-after-restart",
      "fresh-after-restart",
      expect.arrayContaining([[true]]),
    ]);
  });

  it("must-1 A（未反映）: 移動が終わらない間の移動先の削除を断り、起動し直してもファイルが残る", async () => {
    const { session, booted } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "A", "lib/x.js": "X" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          attachRealRename(fake);
          fake.runtime.files.rename = vi.fn(() => new Promise<void>(() => undefined));
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    void files.rename("a.js", "lib/a.js");
    const observed1 = await files.remove("lib").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    expect([observed1, booted[1]?.["lib/a.js"], booted[1]?.["lib/x.js"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      "A",
      "X",
    ]);
  });

  it("must-1 A（反映済み）: 移動が表に反映済みで Promise が終わらない間の削除を断り、起動し直してもファイルが残る", async () => {
    const { session, booted } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "A", "lib/x.js": "X" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn((from: string, to: string) => {
            const value = fake.contents.get(from);
            if (value !== undefined) {
              fake.contents.delete(from);
              fake.contents.set(to, value);
            }
            return new Promise<void>(() => undefined);
          });
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    void files.rename("a.js", "lib/a.js");
    const observed1 = await files.remove("lib").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    expect([observed1, booted[1]?.["lib/a.js"], booted[1]?.["lib/x.js"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      "A",
      "X",
    ]);
  });

  it("F1（読み直し成功）: 移動が 1 回目の読み込み中に終わり、削除を断った後で読み直すと、移動先が残る", async () => {
    let finishRename: () => void = () => undefined;
    let releaseFirstRead: () => void = () => undefined;
    let readCount = 0;
    const { session, booted } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "A", "lib/x.js": "X" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn((from: string, to: string) => {
            return new Promise<void>((resolve) => {
              finishRename = () => {
                const value = fake.contents.get(from);
                if (value !== undefined) {
                  fake.contents.delete(from);
                  fake.contents.set(to, value);
                }
                resolve();
              };
            });
          });
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            readCount += 1;
            if (readCount === 1) {
              const snapshot = await origReadAll(opts);
              await new Promise<void>((resolve) => {
                releaseFirstRead = resolve;
              });
              return snapshot;
            }
            return origReadAll(opts);
          });
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    const renaming = files.rename("a.js", "lib/a.js");
    const observed1 = await files.remove("lib").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    const restarting = session.restart();
    await Promise.resolve();
    finishRename();
    await renaming;
    releaseFirstRead();
    await restarting;
    expect([observed1, readCount, booted[1]?.["lib/a.js"], booted[1]?.["lib/x.js"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      2,
      "A",
      "X",
    ]);
  });

  it("F1（読み直し失敗）: 移動が 1 回目の読み込み中に終わり 2 回目の読み込みが終わらなくても、移動先が残る", async () => {
    let finishRename: () => void = () => undefined;
    let releaseFirstRead: () => void = () => undefined;
    let readCount = 0;
    const { session, booted } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "A", "lib/x.js": "X" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          fake.runtime.files.rename = vi.fn((from: string, to: string) => {
            return new Promise<void>((resolve) => {
              finishRename = () => {
                const value = fake.contents.get(from);
                if (value !== undefined) {
                  fake.contents.delete(from);
                  fake.contents.set(to, value);
                }
                resolve();
              };
            });
          });
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            readCount += 1;
            if (readCount === 1) {
              const snapshot = await origReadAll(opts);
              await new Promise<void>((resolve) => {
                releaseFirstRead = resolve;
              });
              return snapshot;
            }
            return new Promise<readonly FileContents[]>(() => undefined);
          });
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    const renaming = files.rename("a.js", "lib/a.js");
    const observed1 = await files.remove("lib").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    const restarting = session.restart();
    await Promise.resolve();
    finishRename();
    await renaming;
    releaseFirstRead();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    expect([observed1, readCount, booted[1]?.["lib/a.js"], booted[1]?.["lib/x.js"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      2,
      "A",
      "X",
    ]);
  });

  it("must-1 B: 削除が終わらない間の名前の変更を断り、起動し直すと削除が反映される", async () => {
    const { session, booted } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "A" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          attachRealRename(fake);
          fake.runtime.files.remove = vi.fn(() => new Promise<void>(() => undefined));
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    void files.remove("a.js");
    const observed1 = await files.rename("a.js", "b.js").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    expect([observed1, booted[1]?.["a.js"], booted[1]?.["b.js"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      undefined,
      undefined,
    ]);
  });

  it("読み込みの間は構造操作を断り書き込みは受け付け、表へ切り替わった後は起動の途中でも受け付ける", async () => {
    let releaseRead: () => void = () => undefined;
    const { session, booted, runtimes, releaseBoot } = setupEmbedded(
      { kind: "empty" },
      {
        holdBoot: true,
        workdir: () => ({ "a.js": "A" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            await new Promise<void>((resolve) => {
              releaseRead = resolve;
            });
            return origReadAll(opts);
          });
        },
      },
    );
    const starting = session.start();
    releaseBoot(0);
    await starting;

    const { files, editorFiles } = session.workspace.getSnapshot();
    if (!files || !editorFiles) throw new Error("files が無い");

    const restarting = session.restart();
    await Promise.resolve();

    const observed1 = await files.createDirectory("dir").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed2 = await files.rename("a.js", "b.js").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed3 = await files.remove("a.js").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed4 = await editorFiles.write("a.js", "during-read");

    releaseRead();
    await vi.advanceTimersByTimeAsync(0);

    const observed5 = await files.rename("a.js", "b.js");
    const observed6 = await files.createDirectory("during-boot");

    releaseBoot(1);
    await restarting;
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      booted[1]?.["a.js"],
      runtimes[1]?.contents.get("b.js"),
      runtimes[1]?.contents.get("a.js"),
    ]).toStrictEqual([
      expect.stringContaining(RESTART_READING_MESSAGE),
      expect.stringContaining(RESTART_READING_MESSAGE),
      expect.stringContaining(RESTART_READING_MESSAGE),
      undefined,
      undefined,
      undefined,
      "during-read",
      "during-read",
      undefined,
    ]);
  });

  it("重ねる処理が失敗した後は、構造操作が前の実行環境へ再び渡る", async () => {
    const { workspace } = fakeWorkspace();
    const recordSaver = createRecordSaver({
      storage: workspace,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: project.version,
      now: () => 9,
    });
    const runtimeFake = fakeRuntime({ "a.js": "A", "package.json": "{}" }, 0);
    const draft = createDraftFiles({ "a.js": "A", "package.json": "{}" });
    const instance = fakeInstance({ runtime: runtimeFake.runtime, touched: true });
    const state = fakeSessionState({
      project,
      embedded: true,
      recordSaver,
      draft,
      current: instance,
      bootFiles: { "a.js": "A", "package.json": "{}" },
      visitorActed: true,
      replayEdits: () => {
        throw new Error("replay failed");
      },
    });
    const workspaceFiles = createWorkspaceFiles(
      forVisitor(state, instance, runtimeFake.runtime.files),
    );
    state.workspaceFiles = workspaceFiles;
    attachSaveWatch(state, instance, runtimeFake.runtime.files);
    const runtimeStore = createStore<Promise<RuntimeResult>>(
      Promise.resolve({
        kind: "running",
        runtime: runtimeFake.runtime,
        database: undefined,
        log: instance.log.log,
        terminal: instance.log.terminal,
      }),
    );
    expect([
      await restartWithWorkdir(state, runtimeStore).then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      await workspaceFiles.files.createDirectory("after-failure"),
      vi.mocked(runtimeFake.runtime.files.createDirectory).mock.calls,
    ]).toStrictEqual([
      expect.stringContaining("replay failed"),
      undefined,
      expect.arrayContaining([["after-failure"]]),
    ]);
  });

  it("断られた構造操作だけでは保存待ちにならない", async () => {
    let releaseRead: () => void = () => undefined;
    const { session, saves } = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => ({ "a.js": "A" }),
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const origReadAll = fake.runtime.files.readAll;
          fake.runtime.files.readAll = vi.fn(async (opts: ReadAllOptions) => {
            await new Promise<void>((resolve) => {
              releaseRead = resolve;
            });
            return origReadAll(opts);
          });
        },
      },
    );
    await session.start();
    const files = session.workspace.getSnapshot().files;
    if (!files) throw new Error("files が無い");

    const restarting = session.restart();
    await Promise.resolve();

    const observed1 = await files.remove("a.js").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed2 = session.savePending.getSnapshot();

    releaseRead();
    await restarting;
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect([observed1, observed2, session.savePending.getSnapshot(), saves.length]).toStrictEqual([
      expect.stringContaining(RESTART_READING_MESSAGE),
      false,
      false,
      0,
    ]);
  });

  const setupReadBeforeOperation = async (workdir: Record<string, string>) => {
    let snapshot: (() => void) | undefined;
    const created = setupEmbedded(
      { kind: "empty" },
      {
        workdir: () => workdir,
        customizeFake: (fake, attempt) => {
          if (attempt !== 1) return;
          const move = (from: string, to: string | undefined) => {
            for (const [path, contents] of [...fake.contents]) {
              if (path !== from && !path.startsWith(`${from}/`)) continue;
              fake.contents.delete(path);
              if (to !== undefined) fake.contents.set(`${to}${path.slice(from.length)}`, contents);
            }
            return new Promise<void>(() => undefined);
          };
          fake.runtime.files.rename = vi.fn((from: string, to: string) => move(from, to));
          fake.runtime.files.remove = vi.fn((target: string) => move(target, undefined));
          const origReadAll = fake.runtime.files.readAll;
          snapshot = () => {
            const entries = origReadAll(RESTART_READ);
            fake.runtime.files.readAll = vi.fn(() => entries);
          };
        },
      },
    );
    await created.session.start();
    const { files } = created.session.workspace.getSnapshot();
    if (!files || !snapshot) throw new Error("files が無い");
    snapshot();
    const restart = async () => {
      const restarting = created.session.restart();
      await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
      await restarting;
      return created.booted[1];
    };
    return { files, restart, session: created.session, booted: created.booted };
  };

  it("読み込みの途中でも、未完了の移動元の名前でのファイル作成を断り、中身が残る", async () => {
    const { files, session, booted } = await setupReadBeforeOperation({ a: "A" });
    void files.rename("a", "t");
    const restarting = session.restart();
    await vi.advanceTimersByTimeAsync(0);
    const observed1 = await files.createDirectory("other").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed2 = await files.write("a", "").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    await restarting;
    expect([observed1, observed2, booted[1]?.["t"], booted[1]?.["a"]]).toStrictEqual([
      expect.stringContaining(RESTART_READING_MESSAGE),
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      "A",
      undefined,
    ]);
  });

  it("must-1: 表に移動前を読み、移動が反映された後の元の名前での作成を断り、中身が残る", async () => {
    const { files, restart } = await setupReadBeforeOperation({ a: "A" });
    void files.rename("a", "t");
    const observed1 = await files.write("a", "").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const booted = await restart();
    expect([observed1, booted?.["t"], booted?.["a"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      "A",
      undefined,
    ]);
  });

  it("must-1: ディレクトリの移動が反映された後の元の名前でのファイル作成を断り、中身が残る", async () => {
    const { files, restart } = await setupReadBeforeOperation({ "d/x": "X" });
    void files.rename("d", "e");
    const observed1 = await files.write("d", "").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const booted = await restart();
    expect([observed1, booted?.["e/x"], booted?.["d/x"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      "X",
      undefined,
    ]);
  });

  it("must-1: ディレクトリの削除が反映された後の同じ名前でのファイル作成を断る", async () => {
    const { files, restart } = await setupReadBeforeOperation({ "d/x": "X" });
    void files.remove("d");
    const observed1 = await files.write("d", "").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const booted = await restart();
    expect([observed1, booted?.["d/x"], booted?.["d"]]).toStrictEqual([
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      undefined,
      undefined,
    ]);
  });
});

describe("手動の保存", () => {
  const written = async ({ session, visitor, latest }: ReturnType<typeof setup>) => {
    await settle(session);
    await (await visitor()).files.write("index.js", "c");
    latest().change("index.js");
  };

  it("待たずに保存し、起動のコマンドを実行したコードは実行し直す", async () => {
    const page = setup();
    await written(page);
    const commands = page.latest().handles.slice(2);
    await expect(page.session.save()).resolves.toStrictEqual({ result: "saved", reruns: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(page.saves.map((record) => record.files["index.js"])).toStrictEqual(["c"]);
    expect(page.session.savedAt.getSnapshot()).toBe(9);
    expect(commands.map((handle) => handle.killed)).toStrictEqual([true, true]);
  });

  it("変更が無くても、起動のコマンドを実行したコードは実行し直す", async () => {
    const { session } = setup();
    await settle(session);
    await expect(session.save()).resolves.toStrictEqual({ result: "saved", reruns: true });
  });

  it("切り替え前の保存は、実行したコードを実行し直さない", async () => {
    const page = setup();
    await written(page);
    const commands = page.latest().handles.slice(2);
    await expect(page.session.saveForSwitch()).resolves.toBe("saved");
    await vi.advanceTimersByTimeAsync(0);
    expect(page.saves.map((record) => record.files["index.js"])).toStrictEqual(["c"]);
    expect(commands.map((handle) => handle.killed)).toStrictEqual([false, false]);
  });

  it("切り替え前の保存が重なっても、「保存」が求めた実行し直しをする", async () => {
    const page = setup();
    await written(page);
    const commands = page.latest().handles.slice(2);
    const pressed = page.session.save();
    const switching = page.session.saveForSwitch();
    await expect(pressed).resolves.toStrictEqual({ result: "saved", reruns: true });
    await expect(switching).resolves.toBe("saved");
    await vi.advanceTimersByTimeAsync(0);
    expect(commands.map((handle) => handle.killed)).toStrictEqual([true, true]);
  });

  it("保存の途中の切り替え前の判定は、書き終えてから ready を返す", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce(page.workspace.save, async (record) => {
      page.saves.push(record);
    });
    void page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    let decided: unknown;
    const decision = prepareNodeSwitch(page.session).then((value) => (decided = value));
    await vi.advanceTimersByTimeAsync(0);
    expect(decided).toBeUndefined();

    release();
    await vi.advanceTimersByTimeAsync(0);
    await decision;

    expect(decided).toStrictEqual({ result: "ready" });
  });

  it("起動の途中は、保存だけをする", async () => {
    const { session, latest } = setup(
      { kind: "empty" },
      { installExit: new Promise<number>(() => undefined) },
    );
    await settle(session);
    await expect(session.save()).resolves.toStrictEqual({ result: "saved", reruns: false });
    expect(latest().calls.filter((call) => call.startsWith("node "))).toStrictEqual([]);
  });

  it("保存に失敗したときは実行し直さず、もう一度の保存で通る", async () => {
    const page = setup();
    const save = page.workspace.save.getMockImplementation();
    page.workspace.save.mockRejectedValue(new Error("失敗"));
    await written(page);
    await expect(page.session.save()).resolves.toStrictEqual({ result: "failed", reruns: false });
    page.workspace.save.mockImplementation(present(save));
    await expect(page.session.save()).resolves.toStrictEqual({ result: "saved", reruns: true });
    expect(page.saves.map((record) => record.files["index.js"])).toStrictEqual(["c"]);
  });

  it("保存できないブラウザでは unavailable を返し、実行し直さない", async () => {
    const { session } = setup({ kind: "unavailable" });
    await settle(session);
    await expect(session.save()).resolves.toStrictEqual({ result: "unavailable", reruns: false });
  });

  it("保存の上限を超えたときは over-limit を返し、実行し直さない", async () => {
    const page = setup();
    await written(page);
    for (let i = 0; i <= SAVE_LIMIT.files; i++) page.latest().contents.set(`f${i}`, "");
    await expect(page.session.save()).resolves.toStrictEqual({
      result: "over-limit",
      reruns: false,
    });
  });

  /** 次の 1 回を、返す関数を呼ぶまで終わらせない。 */
  const holdOnce = <A extends unknown[], R>(
    mock: { mockImplementationOnce: (next: (...args: A) => Promise<R>) => unknown },
    settleWith: (...args: A) => R | Promise<R>,
  ) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    mock.mockImplementationOnce(async (...args: A) => {
      await gate;
      return settleWith(...args);
    });
    return () => release();
  };

  const staleRead = (): readonly FileContents[] => [
    { path: "index.js", kind: "file", size: 1, text: "c" },
  ];

  const startCount = (fake: Fake) => fake.calls.filter((call) => call.startsWith("node ")).length;

  const savedContents = (saves: readonly NodeRecord[]) =>
    saves.map((record) => record.files["index.js"]);

  it.each([
    ["中身を変える", "c"],
    ["中身を変えない", "a"],
  ])(
    "5 秒で終わらず%s書き込みは failed を返して実行し直さず、終わった後の自動保存で失敗を下ろす",
    async (_, written) => {
      const page = setup();
      await settle(page.session);
      const fake = page.latest();
      const { files } = await page.visitor();
      const finish = holdOnce(vi.mocked(fake.runtime.files.write), async (path, text) => {
        fake.contents.set(path, String(text));
      });
      void files.write("index.js", written);
      const saved = page.session.save();
      await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
      await expect(saved).resolves.toStrictEqual({ result: "failed", reruns: false });
      const during = {
        failed: page.session.saveFailed.getSnapshot(),
        pending: page.session.savePending.getSnapshot(),
        starts: startCount(fake),
      };
      finish();
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
      expect({
        during,
        failed: page.session.saveFailed.getSnapshot(),
        pending: page.session.savePending.getSnapshot(),
        last: savedContents(page.saves).at(-1),
      }).toStrictEqual({
        during: { failed: true, pending: true, starts: 2 },
        failed: false,
        pending: false,
        last: written,
      });
    },
  );

  it("読み込みに失敗すると failed を返して失敗を立て、次の手動の保存が通ると下ろす", async () => {
    const page = setup();
    await written(page);
    const { readAll } = page.latest();
    const read = present(readAll.getMockImplementation());
    readAll.mockRejectedValue(new Error("読めない"));
    await expect(page.session.save()).resolves.toStrictEqual({ result: "failed", reruns: false });
    const failed = page.session.saveFailed.getSnapshot();
    readAll.mockImplementation(read);
    await expect(page.session.save()).resolves.toStrictEqual({ result: "saved", reruns: true });
    expect([failed, page.session.saveFailed.getSnapshot()]).toStrictEqual([true, false]);
  });

  it("読み込みの失敗の後、前と同じ中身を自動で保存できたら、書かずに失敗を下ろす", async () => {
    const page = setup();
    await written(page);
    await page.session.save();
    const { files } = await page.visitor();
    await files.write("index.js", "c");
    page.latest().readAll.mockRejectedValueOnce(new Error("読めない"));
    page.latest().readAll.mockRejectedValueOnce(new Error("読めない"));
    await expect(page.session.save()).resolves.toStrictEqual({ result: "failed", reruns: false });
    const failed = page.session.saveFailed.getSnapshot();
    page.latest().change("index.js");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect({
      failed,
      after: page.session.saveFailed.getSnapshot(),
      saves: savedContents(page.saves),
    }).toStrictEqual({ failed: true, after: false, saves: ["c"] });
  });

  it("自動保存の読み込みの途中の手動の保存は、読み直した中身を保存してから終わる", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce(page.latest().readAll, staleRead);
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    await (await page.visitor()).files.write("index.js", "d");
    const saved = page.session.save();
    release();
    await expect(saved).resolves.toStrictEqual({ result: "saved", reruns: true });
    expect(savedContents(page.saves).at(-1)).toBe("d");
  });

  it("保存の途中の書き換えは、自動保存で後から保存する", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce(page.workspace.save, async (record) => {
      page.saves.push(record);
    });
    const saved = page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    await (await page.visitor()).files.write("index.js", "d");
    page.latest().change("index.js");
    release();
    await expect(saved).resolves.toStrictEqual({ result: "saved", reruns: true });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(savedContents(page.saves)).toStrictEqual(["c", "d"]);
  });

  it("保存の途中に何度押しても、もう 1 回だけ保存し、実行し直しは最後に 1 回だけ行う", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce(page.workspace.save, async (record) => {
      page.saves.push(record);
    });
    const { readAll } = page.latest();
    const first = page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    await (await page.visitor()).files.write("index.js", "d");
    const later = [page.session.save(), page.session.save()];
    release();
    const results = await Promise.all([first, ...later]);
    await vi.advanceTimersByTimeAsync(0);
    expect({
      results,
      saves: savedContents(page.saves),
      reads: readAll.mock.calls.length,
      starts: startCount(page.latest()),
    }).toStrictEqual({
      results: Array.from({ length: 3 }, () => ({ result: "saved", reruns: true })),
      saves: ["c", "d"],
      // constraint: 1 回目は、保存が終わる前に読み直すので 2 回読む。重ねた 2 回の押下で足すのは 1 回である
      reads: 3,
      starts: 4,
    });
  });

  it("途中の保存が失敗して最後の保存が通ったときは、saved を返して失敗を下ろす", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce<[NodeRecord], void>(page.workspace.save, () => {
      throw new Error("失敗");
    });
    const first = page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    void page.session.save();
    release();
    await expect(first).resolves.toStrictEqual({ result: "saved", reruns: true });
    expect(page.session.saveFailed.getSnapshot()).toBe(false);
  });

  it("起動し直した後は、「実行」を押すまで保存だけを行い、押した後は実行し直す", async () => {
    const page = setup();
    await settle(page.session);
    await page.session.restart();
    const before = await page.session.save();
    const starts = startCount(page.latest());
    await page.session.run();
    await expect(page.session.save()).resolves.toStrictEqual({ result: "saved", reruns: true });
    expect({ before, starts }).toStrictEqual({
      before: { result: "saved", reruns: false },
      starts: 0,
    });
  });

  it("起動の途中に押した保存は、起動の後に保存だけを行う", async () => {
    const page = setup();
    const saved = page.session.save();
    await settle(page.session);
    await expect(saved).resolves.toStrictEqual({ result: "saved", reruns: false });
    expect(startCount(page.latest())).toBe(2);
  });

  it("起動し直しの途中の保存は、起動し直した後に保存だけを行う", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce(page.latest().readAll, staleRead);
    const restarted = page.session.restart();
    await vi.advanceTimersByTimeAsync(0);
    const saved = page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await restarted;
    await expect(saved).resolves.toStrictEqual({ result: "saved", reruns: false });
    expect(page.session.saveFailed.getSnapshot()).toBe(false);
  });

  it("保存が終わる前に起動し直したときは、失敗とせず、起動し直した後に保存する", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce(page.latest().readAll, staleRead);
    const saved = page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    const restarted = page.session.restart();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await restarted;
    await expect(saved).resolves.toStrictEqual({ result: "saved", reruns: false });
    expect(page.session.saveFailed.getSnapshot()).toBe(false);
  });

  it("保存が終わる前に初期の状態に戻したときは、戻した後の自動の実行だけを行う", async () => {
    const page = setup();
    await written(page);
    const release = holdOnce(page.latest().readAll, staleRead);
    const saved = page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    const reset = page.session.reset();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await reset;
    await expect(saved).resolves.toStrictEqual({ result: "saved", reruns: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(startCount(page.latest())).toBe(2);
  });

  it("初期の状態に戻す途中の保存は、消した中身を書き戻さない", async () => {
    const page = setup();
    await written(page);
    await page.session.save();
    const release = holdOnce(page.workspace.clear, async () => undefined);
    const reset = page.session.reset();
    await vi.advanceTimersByTimeAsync(0);
    const before = page.saves.length;
    const saved = page.session.save();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await reset;
    await expect(saved).resolves.toStrictEqual({ result: "saved", reruns: false });
    await vi.advanceTimersByTimeAsync(SAVE_MAX_DELAY_MS);
    expect(page.saves.slice(before)).toStrictEqual([]);
  });
});

/** `oauth/demo` の保存する DB に、書き換えていない印を置く。 */
const stubCleanMark = () => {
  const storage = fakeStorage();
  storage.setItem("fukuemon-playground:database-clean:node/oauth/demo", "clean");
  vi.stubGlobal("localStorage", storage);
};

describe("確認を出さない初期の状態に戻す", () => {
  const saved: WorkspaceLoad<unknown> = { kind: "saved", record: savedRecord };

  it("確定待ちの間は、保存と DB を消さず、起動し直さない", async () => {
    const { session, workspace, runtimes, databases } = setup(saved, { database: true });
    await settle(session);

    session.pendingReset.start();

    expect([workspace.clear.mock.calls.length, runtimes.length]).toStrictEqual([0, 1]);
    expect(databases.clears.map((clear) => clear.mock.calls.length)).toStrictEqual([0]);
    expect(session.pendingReset.files.getSnapshot()).toBeDefined();
  });

  it("「実行」で確定すると、1 回だけ消して起動し直す", async () => {
    const { session, workspace, runtimes } = setup(saved);
    await settle(session);
    session.pendingReset.start();

    await Promise.all([session.run(), session.run()]);
    await settle(session);

    expect([workspace.clear.mock.calls.length, runtimes.length]).toStrictEqual([1, 2]);
  });

  it("確定待ちの間の書き換えと SQL は、戻した後のファイルと入力欄に残る", async () => {
    const { session, editorFiles } = setup(saved);
    await settle(session);
    session.pendingReset.start();

    await session.pendingReset.files.getSnapshot()?.write("index.js", "typed");
    await vi.waitFor(() => expect(session.pendingReset.state.getSnapshot()).toBe("none"));

    await expect((await editorFiles()).read("index.js")).resolves.toBe("typed");
  });

  it("確定待ちの間の SQL の入力は、戻した後の入力欄に残る", async () => {
    const { session } = setup(saved);
    await settle(session);
    session.pendingReset.start();

    session.setSqlQuery("select 9;");
    await vi.waitFor(() => expect(session.pendingReset.state.getSnapshot()).toBe("none"));

    expect([
      session.pendingReset.state.getSnapshot(),
      session.sqlQuery.getSnapshot(),
    ]).toStrictEqual(["none", "select 9;"]);
  });

  it("記事の切り替えは、確定待ちを戻し終えてから保存して ready にする", async () => {
    const { session, workspace, runtimes } = setup(saved);
    await settle(session);
    session.pendingReset.start();

    await expect(prepareNodeSwitch(session)).resolves.toStrictEqual({ result: "ready" });

    expect([workspace.clear.mock.calls.length, runtimes.length]).toStrictEqual([1, 2]);
    expect(session.pendingReset.state.getSnapshot()).toBe("none");
  });

  it("記事の切り替えは、保存の間に始まった確定待ちを戻し終えてから ready にする", async () => {
    const { session, workspace, runtimes } = setup(saved);
    await settle(session);

    const decision = prepareNodeSwitch(session);
    session.pendingReset.start();

    await expect(decision).resolves.toStrictEqual({ result: "ready" });
    expect([workspace.clear.mock.calls.length, runtimes.length]).toStrictEqual([1, 2]);
    expect(session.pendingReset.state.getSnapshot()).toBe("none");
  });

  it("記事の切り替えの確定で DB の書き換えが分かったら、何も消さずに blocked にする", async () => {
    const { session, workspace, runtimes, databases } = setup(saved, { database: true });
    await settle(session);
    session.pendingReset.start();
    const written = vi.spyOn(session.databaseWritten, "getSnapshot").mockReturnValue(true);

    await expect(prepareNodeSwitch(session)).resolves.toStrictEqual({ result: "blocked" });

    written.mockRestore();
    expect([workspace.clear.mock.calls.length, runtimes.length]).toStrictEqual([0, 1]);
    expect(databases.clears.map((clear) => clear.mock.calls.length)).toStrictEqual([0]);
    expect(session.pendingReset.confirmRequested.getSnapshot()).toBe(true);
  });

  it("保存しない DB の削除が失敗した後の確定は、確認を求めない", async () => {
    vi.useRealTimers();
    const fake = createInProcessDatabase({ initialSql: "create table t (id int)" });
    const session = createNodeSession({
      project: { ...project, database: true },
      saved,
      storage: fakeWorkspace().workspace,
      boot: async ({ files }) => fakeRuntime(files, 0).runtime,
      createDatabase: () => {
        const failing = failingClear(fake);
        const clear = vi.fn(fake.database.clear).mockImplementationOnce(failing.clear);
        return { ...failing, clear };
      },
      bridge: fakeBridge().bridge,
    });
    await session.runtime.getSnapshot();
    const database = session.database;
    assert(database);
    await database.load();
    const release = fake.hold();
    void database.run("insert into t values (1)");
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect(database.clear()).rejects.toThrow("消せない");
    release();
    session.pendingReset.start();

    await session.pendingReset.commit({ leaving: true });

    expect([
      session.pendingReset.confirmRequested.getSnapshot(),
      session.pendingReset.commits.getSnapshot(),
    ]).toStrictEqual([false, 1]);
  }, 20_000);

  it("単独のページの初期の状態に戻すは、DB を消す前に node のつなぎを外し、消せないときは登録し直す", async () => {
    const events: string[] = [];
    const { session, databases } = setup(saved, { database: true, events });
    await settle(session);

    databases.clears[0]?.mockImplementationOnce(async () => {
      events.push("clear-fail");
      throw new Error("clear failed");
    });
    const failedFrom = events.length;
    await expect(session.reset()).rejects.toThrow("clear failed");
    const failed = events.slice(failedFrom);
    const from = events.length;
    await session.reset();

    expect({
      failed: failed.filter((event) => event !== "ready"),
      reset: events.slice(from, from + 2),
    }).toStrictEqual({
      failed: ["unregister node", "clear-fail", "register node"],
      reset: ["unregister node", "clear"],
    });
  });

  it.each([
    { name: "guard が投げる", refused: undefined, confirm: true, failed: undefined },
    {
      name: "ロックを取れない",
      refused: { message: "DB は別のタブで使っています" },
      confirm: false,
      failed: "other",
    },
  ])("$name ときは、node のつなぎを外さず、登録もしない", async ({ refused, confirm, failed }) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const events: string[] = [];
    const clear = vi.fn(async () => undefined);
    let claimed = true;
    const session = createNodeSession({
      project: { ...project, database: true },
      saved,
      storage: fakeWorkspace().workspace,
      boot: async ({ files }) => fakeRuntime(files, 0).runtime,
      createDatabase: () =>
        fakeWorkerSqlDatabase({
          clear,
          claimed: () => claimed,
          claim: async () => {
            // constraint: ロックを待つ間に書き換わった扱いにすると、確定の前の確認を通り、guard だけが投げる
            if (!refused) {
              vi.spyOn(session.databaseWritten, "getSnapshot").mockReturnValue(true);
            }
            return refused;
          },
        }),
      bridge: fakeBridge(events).bridge,
      now: () => 9,
    });
    await settle(session);
    claimed = false;
    const from = events.length;
    session.pendingReset.start();

    await session.pendingReset.commit({ leaving: true });

    expect({
      bridge: events.slice(from),
      cleared: clear.mock.calls.length,
      confirm: session.pendingReset.confirmRequested.getSnapshot(),
      failed: session.pendingReset.failed.getSnapshot(),
    }).toStrictEqual({ bridge: [], cleared: 0, confirm, failed });
    logged.mockRestore();
  });

  it("ページを離れる確定は、保存と DB を消すだけで起動し直さない", async () => {
    // constraint: 保存する DB の印が無いと、前に書き換えた扱いになり、確定が確認に替わる
    stubCleanMark();
    const { session, workspace, runtimes, databases } = setup(saved, { database: true });
    await settle(session);
    session.pendingReset.start();

    await session.pendingReset.commit({ leaving: true });

    expect([workspace.clear.mock.calls.length, runtimes.length]).toStrictEqual([1, 1]);
    expect(databases.clears.map((clear) => clear.mock.calls.length)).toStrictEqual([1]);
  });

  it.each([
    ["1 回目", 1],
    ["やり直した後", 2],
  ])(
    "起動し直しに失敗しても、確定待ちの間の編集と SQL は、%s の起動と読み込み直しに残る",
    async (_, restarts) => {
      // constraint: 保存する DB の印が無いと、前に書き換えた扱いになり、確定が確認に替わる
      stubCleanMark();
      const page = setup(saved, { database: true });
      await settle(page.session);
      for (let i = 0; i < restarts; i++) {
        page.boot.mockRejectedValueOnce(new Error("起動できない"));
      }
      page.session.pendingReset.start();

      page.session.setSqlQuery("select 9;");
      await page.session.pendingReset.files.getSnapshot()?.write("index.js", "typed");
      await vi.waitFor(() => expect(page.session.pendingReset.state.getSnapshot()).toBe("none"));
      await vi.advanceTimersByTimeAsync(0);
      const record = present(page.saves.at(-1));
      for (let i = 0; i < restarts; i++) {
        await page.session.restart();
      }
      await settle(page.session);
      const reloaded = setup({ kind: "saved", record }, { database: true });
      await settle(reloaded.session);

      expect([
        record.files["index.js"],
        record.sql,
        page.booted.at(-1)?.["index.js"],
        page.session.sqlQuery.getSnapshot(),
        reloaded.booted.at(-1)?.["index.js"],
        reloaded.session.sqlQuery.getSnapshot(),
      ]).toStrictEqual(["typed", "select 9;", "typed", "select 9;", "typed", "select 9;"]);
    },
  );
});

describe("確定の前の DB の書き換えの確認", () => {
  const saved: WorkspaceLoad<unknown> = { kind: "saved", record: savedRecord };

  /** ほかのタブが使っている DB を持つ画面。DB の印は、書き換えていないことを示す。 */
  const openOccupied = async () => {
    stubCleanMark();
    vi.stubGlobal("indexedDB", {
      databases: async () => [{ name: "/pglite/node/oauth/demo" }],
    });
    const deleted = vi.fn();
    const { workspace } = fakeWorkspace();
    let release: () => void = () => undefined;
    const session = createNodeSession({
      project: { ...project, database: true },
      saved,
      storage: workspace,
      embedId: "oauth/demo",
      boot: async ({ files }) => fakeRuntime(files, 0).runtime,
      createDatabase: (options) => {
        const fake = createInProcessDatabase(options);
        release = fake.useElsewhere();
        const clear = async () => {
          await fake.database.clear();
          deleted();
        };
        return { ...fake.database, clear };
      },
      bridge: fakeBridge().bridge,
    });
    await session.runtime.getSnapshot();
    return { session, workspace, deleted, release: () => release() };
  };

  it("ロックを取った後に読み直した印に書き換えがあるときは、消さずに確認を求める", async () => {
    vi.useRealTimers();
    const { session, workspace, deleted, release } = await openOccupied();
    session.pendingReset.start();
    localStorage.setItem("fukuemon-playground:database-written:node/oauth/demo", "written");
    release();

    await session.pendingReset.commit();

    expect([
      session.pendingReset.confirmRequested.getSnapshot(),
      session.pendingReset.failed.getSnapshot(),
      deleted.mock.calls.length,
      workspace.clear.mock.calls.length,
    ]).toStrictEqual([true, undefined, 0, 0]);
  }, 20_000);

  it("ほかのタブが DB を使っているときの確定は失敗し、DB と保存したファイルを消さない", async () => {
    vi.useRealTimers();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { session, workspace, deleted } = await openOccupied();
    session.pendingReset.start();

    await session.pendingReset.commit();

    expect([
      session.pendingReset.confirmRequested.getSnapshot(),
      session.pendingReset.failed.getSnapshot(),
      deleted.mock.calls.length,
      workspace.clear.mock.calls.length,
    ]).toStrictEqual([false, "in-use", 0, 0]);
    logged.mockRestore();
  }, 20_000);
  const UNCHANGED = ["10", "f"];
  const WRITTEN = ["10", "t"];
  const never = () => new Promise<never>(() => undefined);
  const answered = async () => ({ results: [], ms: 0 });

  const open = async () => {
    const run = vi.fn<WorkerSqlDatabase["run"]>(answered);
    const probe = vi.fn<WorkerSqlDatabase["probe"]>(async () => UNCHANGED);
    const clear = vi.fn(async () => undefined);
    const { workspace, saves } = fakeWorkspace();
    const session = createNodeSession({
      project: { ...project, database: true },
      saved,
      storage: workspace,
      boot: async ({ files }) => fakeRuntime(files, 0).runtime,
      createDatabase: () => fakeWorkerSqlDatabase({ run, probe, clear }),
      bridge: fakeBridge().bridge,
      now: () => 9,
    });
    await settle(session);
    const send = () => {
      void present(session.database).run("insert into t values (1)");
    };
    const outcome = () => ({
      cleared: clear.mock.calls.length,
      confirm: session.pendingReset.confirmRequested.getSnapshot(),
      failed: session.pendingReset.failed.getSnapshot(),
    });
    return { session, run, probe, clear, saves, send, outcome };
  };

  it.each([
    ["run の応答", (page: Awaited<ReturnType<typeof open>>) => page.run.mockImplementation(never)],
    [
      "判定の応答",
      (page: Awaited<ReturnType<typeof open>>) => page.probe.mockImplementation(never),
    ],
  ])("%sが 3 秒を超えて無いときは、消さずに確認を求める", async (_, hold) => {
    const page = await open();
    hold(page);
    page.send();
    page.session.pendingReset.start();

    const first = page.session.pendingReset.commit();
    const second = page.session.pendingReset.commit();
    await vi.advanceTimersByTimeAsync(2_999);
    const waiting = page.session.pendingReset.state.getSnapshot();
    await vi.advanceTimersByTimeAsync(1);

    expect([waiting, await first, await second, page.outcome()]).toStrictEqual([
      "pending",
      false,
      false,
      { cleared: 0, confirm: true, failed: undefined },
    ]);
  });

  it.each([
    ["書き換えた", async () => WRITTEN],
    [
      "判定できない",
      async () => {
        throw new Error("読めない");
      },
    ],
  ])("判定が「%s」のときは、消さずに確認を求める", async (_, judged) => {
    const page = await open();
    page.probe.mockResolvedValueOnce(UNCHANGED).mockImplementation(judged);
    page.send();
    page.session.pendingReset.start();

    const result = page.session.pendingReset.commit();
    await vi.advanceTimersByTimeAsync(100);

    expect([await result, page.outcome()]).toStrictEqual([
      false,
      { cleared: 0, confirm: true, failed: undefined },
    ]);
  });

  it("判定が書き換えなしのときは、1 回だけ消す", async () => {
    const page = await open();
    page.send();
    page.session.pendingReset.start();

    const results = Promise.all([
      page.session.pendingReset.commit(),
      page.session.pendingReset.commit(),
    ]);
    await vi.advanceTimersByTimeAsync(100);

    expect([await results, page.outcome()]).toStrictEqual([
      [true, true],
      { cleared: 1, confirm: false, failed: undefined },
    ]);
  });

  it("判定を待つ間に取り消すと、何も消えない", async () => {
    const page = await open();
    page.run.mockImplementation(never);
    page.send();
    page.session.pendingReset.start();

    const result = page.session.pendingReset.commit();
    page.session.pendingReset.undo();
    await vi.advanceTimersByTimeAsync(5_000);

    expect([await result, page.outcome()]).toStrictEqual([
      false,
      { cleared: 0, confirm: false, failed: undefined },
    ]);
  });

  it("消す直前に書き込みが来たときは、消さずに確認を求め、その後の編集を保存する", async () => {
    const page = await open();
    page.session.pendingReset.start();

    const result = page.session.pendingReset.commit();
    page.run.mockImplementation(never);
    page.send();
    const committed = await result;
    const current = await page.session.runtime.getSnapshot();
    if (current.kind !== "running") throw new Error("起動していない");
    await present(current.editorFiles).write("index.js", "after");
    await vi.advanceTimersByTimeAsync(SAVE_MAX_DELAY_MS);

    expect([committed, page.outcome(), page.saves.at(-1)?.files["index.js"]]).toStrictEqual([
      false,
      { cleared: 0, confirm: true, failed: undefined },
      "after",
    ]);
  });

  it("起動し直しからの確定で、消す直前に書き込みが来たときは、件数を消さない", async () => {
    const page = await open();
    page.session.pendingReset.start();
    const before = page.session.errorClears.getSnapshot();

    const result = page.session.restart();
    page.run.mockImplementation(never);
    page.send();
    await result;

    expect([page.outcome(), page.session.errorClears.getSnapshot() - before]).toStrictEqual([
      { cleared: 0, confirm: true, failed: undefined },
      0,
    ]);
  });

  it("確認のダイアログの「戻す」は、判定が済んでいなくても消す", async () => {
    const page = await open();
    page.run.mockImplementation(never);
    page.send();

    await page.session.reset();

    expect(page.clear).toHaveBeenCalledTimes(1);
  });
});

describe("起動のコマンドの終了の失敗", () => {
  /** 起動のコマンドを、待ち受けたかと終了コードをテストが決めるプロセスにして、実行する。 */
  const run = async (listens: readonly boolean[]) => {
    const context = setup({ kind: "saved", record: savedRecord });
    await settle(context.session);
    const finishes: ((code: number) => void)[] = [];
    let started = 0;
    vi.mocked(context.latest().runtime.processes.start).mockImplementation(async () => {
      const listened = listens[started++ % listens.length] === true;
      let finish: (code: number) => void = () => undefined;
      const exit = new Promise<number>((resolve) => (finish = resolve));
      finishes.push(finish);
      return {
        id: `c${started}`,
        output: createOutputLog(),
        write: () => undefined,
        resize: () => undefined,
        kill: () => finish(130),
        exit,
        hasListened: () => listened,
        listenedPorts: () => (listened ? [3000] : []),
      };
    });
    await context.session.run();
    const exit = async (index: number, code = 0) => {
      finishes.at(index - listens.length)?.(code);
      await vi.advanceTimersByTimeAsync(0);
    };
    const failureLines = async () =>
      (await context.log()).getSnapshot().filter((line) => line.kind === "error").length;
    return { ...context, exit, failureLines };
  };

  it("両方が待ち受け、片方の画面だけが出た後の終了コード 0 は、失敗にしない", async () => {
    const { session, latest, exit, failureLines } = await run([true, true]);
    showScreen(session, latest());
    await exit(1);
    expect([session.startFailures.getSnapshot(), await failureLines()]).toStrictEqual([0, 0]);
  });

  it("片方の画面が出た後でも、待ち受けないまま終了コード 0 で終わったコマンドは、失敗にする", async () => {
    const { session, latest, exit, failureLines } = await run([true, false]);
    showScreen(session, latest());
    await exit(1);
    expect([session.startFailures.getSnapshot(), await failureLines()]).toStrictEqual([1, 1]);
  });

  it("画面が出た印は、実行するたびに戻し、次の画面の前の終了を失敗にする", async () => {
    const { session, latest, exit } = await run([true, true]);
    showScreen(session, latest());
    latest().closePort(3000);
    await session.run();
    expect(session.screenShown.getSnapshot()).toBe(false);
    await exit(0);
    expect(session.startFailures.getSnapshot()).toBe(1);
  });

  it("起動し直しで破棄する実行環境のコマンドの終了は、数えない", async () => {
    const { session, exit, latest } = await run([false, false]);
    vi.mocked(latest().runtime.dispose).mockImplementation(async () => {
      await exit(0, 1);
    });
    await session.restart();
    expect(session.startFailures.getSnapshot()).toBe(0);
  });

  it("「実行」、起動し直し、初期の状態に戻すで、件数を消す操作を数える", async () => {
    const { session } = await run([true, true]);
    const before = session.errorClears.getSnapshot();
    await session.run();
    await session.restart();
    await session.reset();
    expect(session.errorClears.getSnapshot() - before).toBe(3);
  });

  it("保存の後の自動の実行し直しでは、件数を消す操作を数えない", async () => {
    const { session, latest } = await run([true, true]);
    const before = session.errorClears.getSnapshot();
    latest().change("index.js", "c");
    await expect(session.save()).resolves.toMatchObject({ reruns: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(session.errorClears.getSnapshot()).toBe(before);
  });

  it("「実行」、保存の後の自動の実行し直し、起動し直し、初期の状態に戻すで、始めたその場で launches を増やす", async () => {
    const { session, latest } = await run([true, true]);
    const counts = [session.launches.getSnapshot()];
    const record = () => counts.push(session.launches.getSnapshot());
    const running = session.run();
    record();
    await running;
    latest().change("index.js", "c");
    await expect(session.save()).resolves.toMatchObject({ reruns: true });
    record();
    await vi.advanceTimersByTimeAsync(0);
    const restarting = session.restart();
    record();
    await restarting;
    const resetting = session.reset();
    record();
    await resetting;
    session.pendingReset.start();
    record();
    const [first = 0] = counts;
    expect(counts.map((count) => count - first)).toStrictEqual([0, 1, 2, 3, 4, 5]);
  });

  it("保存を待つ間に「実行」を呼ぶと、保存の後の自動の実行し直しは launches を増やさないこと", async () => {
    const { session, latest } = await run([true, true]);
    const before = session.launches.getSnapshot();
    latest().change("index.js", "c");
    const saving = session.save();
    const running = session.run();
    await expect(saving).resolves.toMatchObject({ reruns: true });
    await running;
    await vi.advanceTimersByTimeAsync(0);
    expect(session.launches.getSnapshot() - before).toBe(1);
  });

  it.each([
    ["確定できると true", false, true],
    ["消せないと false", true, false],
  ])("確定待ちの「実行」は、%s を知らせること", async (_name, fails, started) => {
    const { session, workspace } = await run([true, true]);
    if (fails) workspace.clear.mockRejectedValueOnce(new Error("消せない"));
    session.pendingReset.start();
    const onSettled = vi.fn();
    await session.run(onSettled);
    expect(onSettled.mock.calls).toStrictEqual([[started]]);
  });

  it("実行し直さない保存では、launches を増やさない", async () => {
    const { session, latest } = await run([true, true]);
    await session.restart();
    const before = session.launches.getSnapshot();
    latest().change("index.js", "c");
    await expect(session.save()).resolves.toMatchObject({ reruns: false });
    expect(session.launches.getSnapshot()).toBe(before);
  });

  it("止めた後も待ち受けに残る、前の実行のポートの画面の知らせは、数えない", async () => {
    const { session, latest } = await run([true, true]);
    latest().openPort(3000);
    const rerun = session.run();
    await vi.advanceTimersByTimeAsync(2_000);
    await rerun;
    session.markScreenShown(3000);
    expect(session.screenShown.getSnapshot()).toBe(false);
  });

  it.each(["restart", "reset"] as const)(
    "%s は、起動を待たずに件数を消し、実行環境が替わるまで replacing にする",
    async (operation) => {
      const { session, latest } = await run([true, true]);
      let release: () => void = () => undefined;
      vi.mocked(latest().runtime.dispose).mockReturnValueOnce(
        new Promise<void>((resolve) => (release = resolve)),
      );
      const before = session.errorClears.getSnapshot();
      const done = session[operation]();
      await vi.advanceTimersByTimeAsync(0);
      expect([
        session.errorClears.getSnapshot() - before,
        session.replacing.getSnapshot(),
      ]).toStrictEqual([1, true]);
      release();
      await done;
      expect([
        session.errorClears.getSnapshot() - before,
        session.replacing.getSnapshot(),
      ]).toStrictEqual([1, false]);
    },
  );

  it("確認を出さない「初期の状態に戻す」は、押した時点で件数を消し、取り消しても数える状態にする", async () => {
    const { session } = await run([true, true]);
    const before = session.errorClears.getSnapshot();
    session.pendingReset.start();
    session.pendingReset.undo();
    expect([
      session.errorClears.getSnapshot() - before,
      session.replacing.getSnapshot(),
    ]).toStrictEqual([1, false]);
  });

  it("確認を出さない「初期の状態に戻す」の確定では、件数を消し直さない", async () => {
    const { session } = await run([true, true]);
    session.pendingReset.start();
    const before = session.errorClears.getSnapshot();
    await expect(session.pendingReset.commit()).resolves.toBe(true);
    expect([
      session.errorClears.getSnapshot() - before,
      session.replacing.getSnapshot(),
    ]).toStrictEqual([0, false]);
  });

  it("確定待ちの間の起動し直しは、件数を消す", async () => {
    const { session } = await run([true, true]);
    session.pendingReset.start();
    const before = session.errorClears.getSnapshot();
    await session.restart();
    expect(session.errorClears.getSnapshot() - before).toBe(1);
  });

  it("起動のコマンドを始められない失敗と、npm install の失敗は、数えない", async () => {
    const failedStart = setup({ kind: "saved", record: savedRecord });
    await settle(failedStart.session);
    vi.mocked(failedStart.latest().runtime.processes.start).mockRejectedValue(new Error("x"));
    await expect(failedStart.session.run()).rejects.toThrow("x");
    const failedInstall = setup({ kind: "empty" }, { installExit: 1 });
    await settle(failedInstall.session);
    expect([
      failedStart.session.startFailures.getSnapshot(),
      failedInstall.session.startFailures.getSnapshot(),
    ]).toStrictEqual([0, 0]);
  });
});

describe("サーバーの起動の失敗", () => {
  /** 2 つの起動のコマンドを、番号ごとに start の成否と待ち受けを決めて実行する。 */
  const run = async (plan: readonly ({ listens: boolean; port?: number } | "cannot-start")[]) => {
    const context = setup({ kind: "saved", record: savedRecord });
    await settle(context.session);
    const finishes: ((code: number) => void)[] = [];
    let started = 0;
    vi.mocked(context.latest().runtime.processes.start).mockImplementation(async () => {
      const step = plan[started++ % plan.length];
      if (step === undefined || step === "cannot-start") throw new Error("起動できない");
      let finish: (code: number) => void = () => undefined;
      const exit = new Promise<number>((resolve) => (finish = resolve));
      finishes.push(finish);
      return {
        id: `c${started}`,
        output: createOutputLog(),
        write: () => undefined,
        resize: () => undefined,
        kill: () => finish(130),
        exit,
        hasListened: () => step.listens,
        listenedPorts: () => (step.listens ? [step.port ?? 3000] : []),
      };
    });
    await context.session.run().catch(() => undefined);
    const exit = async (index: number, code: number) => {
      finishes[index]?.(code);
      await vi.advanceTimersByTimeAsync(0);
    };
    return { ...context, exit, failure: () => context.session.serverFailure.getSnapshot() };
  };
  const exited = { kind: "exited", startFailures: 1 };

  it.each([
    { listens: false, code: 1 },
    { listens: false, code: 0 },
    { listens: true, code: 1 },
    { listens: true, code: 0 },
  ])("画面が出る前の終了は失敗にする（待ち受け $listens、終了コード $code）", async (input) => {
    const { exit, failure } = await run([{ listens: input.listens }, { listens: false }]);
    await exit(0, input.code);
    expect(failure()).toStrictEqual(exited);
  });

  it.each([0, 1])("画面が出た後の終了コード %i は、起動の失敗にしない", async (code) => {
    const { session, latest, exit, failure } = await run([{ listens: true }, { listens: false }]);
    showScreen(session, latest());
    await exit(1, code);
    expect(failure()).toBeUndefined();
  });

  it("実行し直すと失敗を戻し、止めたコマンドの終了は数えない", async () => {
    const { session, exit, failure } = await run([{ listens: false }, { listens: false }]);
    await exit(0, 1);
    await session.run();
    expect(failure()).toBeUndefined();
  });

  it.each([
    ["1 つ目", ["cannot-start", { listens: true }]],
    ["2 つ目", [{ listens: true }, "cannot-start"]],
  ] as const)(
    "%s を始められなくても、もう片方を起動し、失敗の表示にせず、画面を出せる",
    async (_, plan) => {
      const { session, failure, latest, log } = await run(plan);
      showScreen(session, latest());
      expect((await log()).getSnapshot().filter((line) => line.kind === "error")).toHaveLength(0);
      expect([
        vi.mocked(latest().runtime.processes.start).mock.calls.length >= 2,
        failure(),
        session.commandFailed.getSnapshot(),
        session.screenShown.getSnapshot(),
      ]).toStrictEqual([true, undefined, true, true]);
    },
  );

  it("片方の読み込みの途中にもう片方が終わって失敗にした後でも、読み込みが終わると画面を出す", async () => {
    const { session, latest, exit, failure } = await run([{ listens: true }, { listens: false }]);
    await exit(1, 1);
    showScreen(session, latest());
    expect([failure(), session.screenShown.getSnapshot()]).toStrictEqual([exited, true]);
  });

  it("片方を始められず、もう片方も画面の前に終わると、終了の失敗にする", async () => {
    const { exit, failure } = await run(["cannot-start", { listens: false }]);
    await exit(0, 0);
    expect(failure()).toStrictEqual(exited);
  });

  it("待ち受けたコマンドを止めた後は、ポートが一覧から消えるのを待って起動する", async () => {
    const { session, latest } = await run([{ listens: true }, { listens: true }]);
    const listeners = new Set<() => void>();
    const listening: OpenPort = { port: 3000, url: "", relayUrl: "", sandbox: "", allow: "" };
    let open: readonly OpenPort[] = [listening];
    const { ports } = latest().runtime;
    vi.spyOn(ports, "getSnapshot").mockImplementation(() => open);
    vi.spyOn(ports, "subscribe").mockImplementation((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    });
    const before = vi.mocked(latest().runtime.processes.start).mock.calls.length;
    const rerun = session.run();
    await vi.advanceTimersByTimeAsync(0);
    const whileOpen = vi.mocked(latest().runtime.processes.start).mock.calls.length;
    open = [];
    for (const listener of listeners) listener();
    await rerun;
    expect([
      whileOpen - before,
      vi.mocked(latest().runtime.processes.start).mock.calls.length - before,
    ]).toStrictEqual([0, 2]);
  });

  it("1 つも始められないと、始められなかった失敗にし、ターミナルのサーバーの画面は受ける", async () => {
    const { session, latest, failure } = await run(["cannot-start", "cannot-start"]);
    showScreen(session, latest());
    expect([failure(), session.screenShown.getSnapshot()]).toStrictEqual([
      { kind: "not-started" },
      true,
    ]);
  });

  const notExited = { listens: false };
  const port3000 = (fake: Fake) => fake.openPort(3000);

  it("待ち受けないコマンドが動く間に、新しいポートの画面の知らせが届くと、画面を出す", async () => {
    const { session, latest } = await run([notExited, notExited]);
    showScreen(session, latest(), 4000);
    expect(session.screenShown.getSnapshot()).toBe(true);
  });

  it("終了したコマンドのポートの知らせは数えず、一度消えて開き直すと数える", async () => {
    const { session, latest, exit, failure } = await run([{ listens: true }, notExited]);
    port3000(latest());
    await exit(0, 1);
    session.markScreenShown(3000);
    expect([failure(), session.screenShown.getSnapshot()]).toStrictEqual([exited, false]);
    latest().closePort(3000);
    showScreen(session, latest());
    expect(session.screenShown.getSnapshot()).toBe(true);
  });

  /** 前からあるサーバーの画面を 3000 番に出してから、実行し直す。 */
  const rerunWithScreen = async (plan: Parameters<typeof run>[0] = [notExited, notExited]) => {
    const context = await run(plan);
    showScreen(context.session, context.latest());
    await context.session.run().catch(() => undefined);
    return context;
  };

  it("前からあるサーバーの知らせでは、段階の表示を消さない", async () => {
    const { session } = await rerunWithScreen();
    session.markScreenShown(3000);
    expect([session.screenShown.getSnapshot(), session.uncovered.getSnapshot()]).toStrictEqual([
      false,
      false,
    ]);
  });

  it("前からあるサーバーの画面があれば、コマンドが画面の前に終わっても、失敗にせずその画面を出す", async () => {
    const { session, exit, failure, log } = await rerunWithScreen();
    await exit(2, 0);
    expect([failure(), session.screenShown.getSnapshot()]).toStrictEqual([undefined, true]);
    expect((await log()).getSnapshot().filter((line) => line.kind === "error")).toHaveLength(1);
    expect(session.startFailures.getSnapshot()).toBe(1);
  });

  it("前からあるサーバーの画面があれば、コマンドを始められなくても、その画面を出す", async () => {
    const { session, failure } = await rerunWithScreen(["cannot-start", "cannot-start"]);
    expect([failure(), session.screenShown.getSnapshot()]).toStrictEqual([undefined, true]);
    expect(session.commandFailed.getSnapshot()).toBe(true);
  });

  it("画面が出たことのない前からのポートは、戻さずに失敗にし、後で知らせが届くと出す", async () => {
    const { session, latest, exit, failure } = await run([notExited, notExited]);
    port3000(latest());
    await session.run();
    await exit(2, 1);
    expect([failure()?.kind, session.screenShown.getSnapshot()]).toStrictEqual(["exited", false]);
    session.markScreenShown(3000);
    expect(session.screenShown.getSnapshot()).toBe(true);
  });

  it("終了したコマンドが使っていたポートのサーバーは、前からあるサーバーとして戻し、空くのを待たない", async () => {
    const { session, latest, exit, failure } = await run([
      { listens: true },
      notExited,
      notExited,
      notExited,
    ]);
    port3000(latest());
    await exit(0, 1);
    latest().closePort(3000);
    showScreen(session, latest());
    await session.run();
    await exit(2, 1);
    expect([failure(), session.screenShown.getSnapshot()]).toStrictEqual([undefined, true]);
  });

  it("列で待つ間に画面が出たターミナルのサーバーへ、起動のコマンドの失敗で戻す", async () => {
    const { session, latest, exit, failure } = await run([
      { listens: true, port: 3001 },
      notExited,
    ]);
    latest().openPort(3001);
    // constraint: 前のポートが一覧に残ると、次の実行は空くのを待つ。その間に押した「実行」は列で待つ
    const first = session.run();
    await vi.advanceTimersByTimeAsync(0);
    const second = session.run();
    await vi.advanceTimersByTimeAsync(0);
    showScreen(session, latest());
    await vi.advanceTimersByTimeAsync(4_000);
    await Promise.all([first, second]);
    await exit(4, 1);
    expect([failure(), session.screenShown.getSnapshot()]).toStrictEqual([undefined, true]);
  });

  describe("起動のコマンドのポートの読み込みが時間切れになるとき", () => {
    const listening = { listens: true };
    const timedOutAfterRerun = async (terminal: number, port: number) => {
      const context = await run([notExited, notExited, listening, notExited]);
      showScreen(context.session, context.latest(), terminal);
      await context.session.run();
      context.latest().openPort(3000);
      context.session.markScreenTimedOut(port);
      return context;
    };

    it("前からあるサーバーの画面があれば、そのポートに戻す", async () => {
      const { session } = await timedOutAfterRerun(4000, 3000);
      expect([session.uncovered.getSnapshot(), session.restoredPort.getSnapshot()]).toStrictEqual([
        true,
        4000,
      ]);
    });

    it("起動のコマンドのものでないポートの時間切れでは、戻さない", async () => {
      const { session } = await timedOutAfterRerun(4000, 4000);
      expect(session.uncovered.getSnapshot()).toBe(false);
    });
  });

  describe("起動のコマンドが待ち受けも終わりもしないとき", () => {
    it.each([
      [29_999, false],
      [30_000, true],
    ])("%i ms の時点で、前からあるサーバーの画面に戻したかは %s", async (ms, uncovered) => {
      const { session } = await rerunWithScreen();
      await vi.advanceTimersByTimeAsync(ms);
      expect([session.uncovered.getSnapshot(), session.screenShown.getSnapshot()]).toStrictEqual([
        uncovered,
        false,
      ]);
    });

    it("戻せる画面が無ければ段階を続け、後で前からのポートの知らせが届くと戻す", async () => {
      const { session, latest } = await run([notExited, notExited]);
      port3000(latest());
      await session.run();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(session.uncovered.getSnapshot()).toBe(false);
      session.markScreenShown(3000);
      expect(session.uncovered.getSnapshot()).toBe(true);
    });

    it("戻したサーバーが終わると、段階の表示に戻す", async () => {
      const { session, latest } = await rerunWithScreen();
      await vi.advanceTimersByTimeAsync(30_000);
      latest().closePort(3000);
      expect(session.uncovered.getSnapshot()).toBe(false);
    });

    it("待ち受けているコマンドがあれば、戻さない", async () => {
      const { session } = await rerunWithScreen([
        notExited,
        notExited,
        notExited,
        { listens: true },
      ]);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(session.uncovered.getSnapshot()).toBe(false);
    });

    it("29 秒で実行し直すと、時間を測り直す", async () => {
      const { session } = await rerunWithScreen();
      await vi.advanceTimersByTimeAsync(29_000);
      await session.run();
      await vi.advanceTimersByTimeAsync(29_000);
      expect(session.uncovered.getSnapshot()).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(session.uncovered.getSnapshot()).toBe(true);
    });

    it("起動し直した後は、前の実行環境の時間で戻さない", async () => {
      const { session, latest } = await rerunWithScreen();
      await vi.advanceTimersByTimeAsync(10_000);
      await session.restart();
      port3000(latest());
      await session.run();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(session.uncovered.getSnapshot()).toBe(false);
    });

    it("戻した後に、待ち受けたコマンドが画面の前に終了コード 0 で終わると、「ログ」に行を出す", async () => {
      const late = { listens: false, port: 3001 };
      const { session, exit, log } = await rerunWithScreen([notExited, notExited, late]);
      await vi.advanceTimersByTimeAsync(30_000);
      late.listens = true;
      await exit(2, 0);
      expect((await log()).getSnapshot().filter((line) => line.kind === "error")).toHaveLength(1);
      expect(session.screenShown.getSnapshot()).toBe(true);
    });
  });
});
