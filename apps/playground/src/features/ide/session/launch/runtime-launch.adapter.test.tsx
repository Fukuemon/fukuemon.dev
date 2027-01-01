// @vitest-environment jsdom
import type { BootOptions, NodeRuntime, ProcessHandle } from "@fukuemon/node-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi, afterEach } from "vitest";

import { createStore } from "../../../../shared/store/store";
import { BOOT_STAGE_MESSAGES, INSTALL_TIMEOUT_MS, waitingServerLabel } from "../messages.logic";
import { bootEmbedded, createInstance, launch } from "./runtime-launch.adapter";
import { reactViteProject } from "../../../../domain/samples/react-vite";
import { createDraftFiles } from "../save/draft-files.adapter";
import { createWorkspaceFiles } from "../save/workspace-files.adapter";
import type { Startup } from "../session-state.logic";
import { StartupMessage } from "../../preview/StartupMessage.view";
import {
  fakeInstance,
  fakeRuntime,
  fakeRuntimeFiles,
  fakeSessionState,
} from "../fake-session.adapter";

/** 起動の Promise を解決しないで、起動の段階を出せる状態。 */
function setup() {
  let options: BootOptions | undefined;
  let fail: (error: unknown) => void = () => undefined;
  const state = fakeSessionState({
    reportsBoot: true,
    boot: (received: BootOptions) => {
      options = received;
      return new Promise<NodeRuntime>((_, reject) => {
        fail = reject;
      });
    },
    startup: createStore<Startup>({ kind: "installing", autoStart: true }),
    bootFailed: createStore(false),
  });
  const result = launch(state, {}, { autoStart: true, touched: false });
  return { state, result, options: () => options, fail: () => fail(new Error("boot")) };
}

describe("起動の段階", () => {
  it("reportsBoot を渡さないときは、受け口を足さない", () => {
    let received: BootOptions | undefined;
    const state = fakeSessionState({
      boot: (options: BootOptions) => {
        received = options;
        return new Promise<NodeRuntime>(() => undefined);
      },
      startup: createStore<Startup>({ kind: "installing", autoStart: true }),
      bootFailed: createStore(false),
    });
    void launch(state, {}, { autoStart: true, touched: false });
    expect(received).toStrictEqual({ files: {} });
  });

  it("段階を、今の実行環境の状態にする", async () => {
    const context = setup();
    context.options()?.onStage?.("disk");
    context.options()?.onStage?.("kernel");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
      stage: "kernel",
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    context.fail();
    await context.result;
    vi.restoreAllMocks();
  });

  it("起動し直した後は、前の実行環境の段階を反映しない", () => {
    const context = setup();
    context.state.current = fakeInstance();
    context.options()?.onStage?.("disk");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
    });
  });

  it("起動が失敗した後の段階は、反映しない", async () => {
    const context = setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    context.fail();
    await context.result;
    vi.restoreAllMocks();
    context.options()?.onStage?.("kernel");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
    });
  });

  it.each(["disk", "kernel"] as const)("起動の進みに %s の段階を出す", (stage) => {
    const markup = renderToStaticMarkup(
      <StartupMessage startup={{ kind: "installing", autoStart: true, stage }} />,
    );
    expect(markup).toContain(BOOT_STAGE_MESSAGES[stage]);
    expect(markup).not.toContain("npm install");
  });

  it.each([
    ["source", "このパッケージは追加できません", "git や URL を指定した依存は取得できません。"],
    [
      "registry",
      "パッケージを取得できませんでした",
      "時間を置いてから、実行環境を再起動してください。",
    ],
    [undefined, "npm install が失敗しました", "ログで原因を確認し"],
  ] as const)(
    "install の失敗の文は、取得の失敗の種類（%s）で分ける",
    (fetchFailure, title, message) => {
      const markup = renderToStaticMarkup(
        <StartupMessage
          startup={{ kind: "install-failed", ...(fetchFailure && { fetchFailure }) }}
        />,
      );
      expect(markup).toContain(title);
      expect(markup).toContain(message);
    },
  );

  it("上限で止めたときは、止めた文と再起動のボタンを出す", () => {
    const markup = renderToStaticMarkup(
      <StartupMessage
        onRestart={() => undefined}
        startup={{ kind: "install-failed", timedOut: true }}
      />,
    );
    expect(markup).toContain("npm install が終わりませんでした");
    expect(markup).toContain(
      "180 秒待っても終わらないので、止めました。編集した内容は残っています。",
    );
    expect(markup).toContain("実行環境を再起動</span></button>");
    expect(markup).not.toContain("初期の状態に戻す");
  });

  it("npm が自分で失敗したときは、再起動のボタンを出さない", () => {
    const markup = renderToStaticMarkup(
      <StartupMessage onRestart={() => undefined} startup={{ kind: "install-failed" }} />,
    );
    expect(markup).not.toContain("<button");
  });

  it("起動のコマンドが終わったときは、直し方と再起動を勧める文を出す", () => {
    const markup = renderToStaticMarkup(
      <StartupMessage
        serverFailure={{ kind: "exited", startFailures: 1 }}
        startup={{ kind: "started" }}
      />,
    );
    expect(markup).toContain(
      "ログで原因を確認し、ファイルを直してから、もう一度実行してください。直らないときは、「…」から「実行環境を再起動」を押してください。",
    );
  });

  it("段階を知らせた実行環境だけ、待ち受けるまで開発サーバーの起動中にする", () => {
    expect(waitingServerLabel({ kind: "started", staged: true })).toBe(
      "開発サーバーを起動しています",
    );
    expect(waitingServerLabel({ kind: "started" })).toBe("サーバーの起動を待っています");
  });
});

describe("lock の無いファイルの起動", () => {
  const { "package-lock.json": lock, ...files } = reactViteProject.files;

  const capture = () => {
    const received: BootOptions[] = [];
    const state = fakeSessionState({
      project: reactViteProject,
      boot: (options: BootOptions) => {
        received.push(options);
        return new Promise<NodeRuntime>(() => undefined);
      },
    });
    return { state, received };
  };

  it("単独の画面の起動は、サンプルの lock を足して boot に渡す", () => {
    const { state, received } = capture();
    void launch(state, files, { autoStart: false, touched: true });
    expect(received[0]?.files).toStrictEqual({ ...files, "package-lock.json": lock });
  });

  it("記事の枠の起動は、サンプルの lock を足して boot に渡す", () => {
    const { state, received } = capture();
    state.draft = createDraftFiles(files);
    state.workspaceFiles = createWorkspaceFiles({
      files: state.draft.files,
      editorFiles: state.draft.files,
    });
    void bootEmbedded(state, createInstance(state, { touched: true }));
    expect(received[0]?.files).toStrictEqual({ ...files, "package-lock.json": lock });
  });
});

describe("npm の退避先が残った起動", () => {
  const files: Record<string, string> = {
    "package.json": "{}",
    "package-lock.json": JSON.stringify({ packages: { "": {} } }),
    "node_modules/.package-lock.json": JSON.stringify({ packages: {} }),
  };
  const shell: ProcessHandle = {
    id: "shell",
    output: { read: () => "", subscribe: () => () => undefined },
    write: () => undefined,
    resize: () => undefined,
    kill: () => undefined,
    exit: new Promise(() => undefined),
    listenedPorts: () => [],
    hasListened: () => false,
  };

  it.each([
    ["退避先があるときは、npm install を実行する", "node_modules/.a-Ab12cD34", 1],
    ["退避先が無いときは、npm install を省く", "node_modules/a", 0],
  ])("%s", async (_, path, installs) => {
    const start = vi.fn(() => new Promise<ProcessHandle>(() => undefined));
    const runtime = fakeRuntime({
      files: fakeRuntimeFiles({
        tree: createStore([{ path, kind: "directory" as const }]),
        read: async (name) => files[name] ?? "",
      }),
      processes: {
        ...fakeRuntime().processes,
        startShell: () => Promise.resolve(shell),
        start,
      },
    });
    const state = fakeSessionState({ boot: () => Promise.resolve(runtime) });
    await launch(state, {}, { autoStart: false, touched: false });
    await new Promise((resolve) => setTimeout(resolve));
    expect(start).toHaveBeenCalledTimes(installs);
    if (installs === 0) {
      expect(state.startup.getSnapshot()).toStrictEqual({ kind: "waiting-run", skipped: true });
    }
  });
});

describe("自動の npm install の待つ上限", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const handle = (exit: Promise<number>, kill: () => void): ProcessHandle => ({
    id: "process",
    output: { read: () => "", subscribe: () => () => undefined },
    write: () => undefined,
    resize: () => undefined,
    kill,
    exit,
    listenedPorts: () => [],
    hasListened: () => false,
  });

  /** npm install が、finish を呼ぶか、終わる kill を呼ぶまで終わらない起動。 */
  const startInstalling = async ({ killEnds = true }: { killEnds?: boolean } = {}) => {
    vi.useFakeTimers();
    let finish: (code: number) => void = () => undefined;
    const exit = new Promise<number>((resolve) => (finish = resolve));
    const kill = vi.fn(() => {
      if (killEnds) finish(128);
    });
    let started = false;
    const runtime = fakeRuntime({
      files: fakeRuntimeFiles({ read: () => Promise.reject(new Error("無い")) }),
      processes: {
        ...fakeRuntime().processes,
        startShell: () => Promise.resolve(handle(new Promise(() => undefined), () => undefined)),
        start: () => {
          started = true;
          return Promise.resolve(handle(exit, kill));
        },
      },
    });
    const state = fakeSessionState({ boot: () => Promise.resolve(runtime) });
    await launch(state, {}, { autoStart: false, touched: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toBe(true);
    return { state, kill, finish };
  };

  it("上限の直前は待ち、超えたら止めて、上限で止めた失敗にする", async () => {
    const { state, kill } = await startInstalling();
    await vi.advanceTimersByTimeAsync(INSTALL_TIMEOUT_MS - 1);
    expect(kill).not.toHaveBeenCalled();
    expect(state.startup.getSnapshot().kind).toBe("installing");
    await vi.advanceTimersByTimeAsync(1);
    expect(kill).toHaveBeenCalledTimes(1);
    expect(state.startup.getSnapshot()).toStrictEqual({ kind: "install-failed", timedOut: true });
    expect(state.current.log.log.getSnapshot().some((line) => line.kind === "error")).toBe(false);
  });

  it("止めても終わらないときは、待つのをやめて上限で止めた失敗にし、後の終了で変わらない", async () => {
    const { state, kill, finish } = await startInstalling({ killEnds: false });
    let installCode: number | undefined;
    void state.current.install.then((code) => (installCode = code));
    await vi.advanceTimersByTimeAsync(INSTALL_TIMEOUT_MS);
    expect(kill).toHaveBeenCalledTimes(1);
    expect(state.startup.getSnapshot().kind).toBe("installing");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(state.startup.getSnapshot()).toStrictEqual({ kind: "install-failed", timedOut: true });
    expect(installCode).toBe(1);
    const log = state.current.log.log.getSnapshot();
    finish(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.startup.getSnapshot()).toStrictEqual({ kind: "install-failed", timedOut: true });
    expect(state.current.log.log.getSnapshot()).toStrictEqual(log);
  });

  it("上限の前に終われば、止めず知らせない", async () => {
    const { state, kill, finish } = await startInstalling();
    finish(0);
    await vi.advanceTimersByTimeAsync(INSTALL_TIMEOUT_MS);
    expect(kill).not.toHaveBeenCalled();
    expect(state.startup.getSnapshot()).toStrictEqual({ kind: "waiting-run" });
  });

  it("npm install が自分で失敗したときは、今の失敗にする", async () => {
    const { state, kill, finish } = await startInstalling();
    finish(1);
    await vi.advanceTimersByTimeAsync(INSTALL_TIMEOUT_MS);
    expect(kill).not.toHaveBeenCalled();
    expect(state.startup.getSnapshot()).toStrictEqual({ kind: "install-failed" });
  });

  it("破棄した実行環境では、上限を超えても何もしない", async () => {
    const { state, kill } = await startInstalling();
    state.current.disposed = true;
    await vi.advanceTimersByTimeAsync(INSTALL_TIMEOUT_MS);
    expect(kill).not.toHaveBeenCalled();
    expect(state.startup.getSnapshot().kind).toBe("installing");
  });
});
