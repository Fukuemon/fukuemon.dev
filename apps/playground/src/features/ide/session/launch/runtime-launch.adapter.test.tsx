// @vitest-environment jsdom
import type { BootOptions, NodeRuntime } from "@fukuemon/node-runtime";
import { NoticeCountButton, NoticePanel, ToastProvider, ToastViewport } from "@fukuemon/ui";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { createStore } from "../../../../shared/store/store";
import { BOOT_NOTICES, BOOT_STAGE_MESSAGES, waitingServerLabel } from "../messages.logic";
import { bootEmbedded, createInstance, launch } from "./runtime-launch.adapter";
import { reactViteProject } from "../../../../domain/samples/react-vite";
import { createDraftFiles } from "../save/draft-files.adapter";
import { createWorkspaceFiles } from "../save/workspace-files.adapter";
import type { SessionBootNotice, Startup } from "../session-state.logic";
import { StartupMessage } from "../../preview/StartupMessage.view";
import { useToolbarNotices } from "../../controls/ToolbarNotices.container";
import { fakeInstance, fakeSessionState } from "../fake-session.adapter";

/** 起動の Promise を解決しないで、起動の知らせを出せる状態。 */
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
    bootNotice: createStore<SessionBootNotice | undefined>(undefined),
  });
  const result = launch(state, {}, { autoStart: true, touched: false });
  return { state, result, options: () => options, fail: () => fail(new Error("boot")) };
}

describe("起動の段階と知らせ", () => {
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

  it("段階と知らせを、今の実行環境の状態にする", async () => {
    const context = setup();
    context.options()?.onStage?.("disk");
    context.options()?.onStage?.("kernel");
    context.options()?.onNotice?.("not-persisted");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
      stage: "kernel",
    });
    expect(context.state.bootNotice.getSnapshot()).toBe("not-persisted");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    context.fail();
    await context.result;
    vi.restoreAllMocks();
  });

  it("起動し直した後は、前の実行環境の段階と知らせを反映しない", () => {
    const context = setup();
    context.state.current = fakeInstance();
    context.options()?.onStage?.("disk");
    context.options()?.onNotice?.("packages-reset");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
    });
    expect(context.state.bootNotice.getSnapshot()).toBeUndefined();
  });

  it("起動が失敗した後の段階と知らせは、反映しない", async () => {
    const context = setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    context.fail();
    await context.result;
    vi.restoreAllMocks();
    context.options()?.onStage?.("kernel");
    context.options()?.onNotice?.("not-persisted");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
    });
    expect(context.state.bootNotice.getSnapshot()).toBeUndefined();
  });

  it.each(["disk", "kernel"] as const)("起動の進みに %s の段階を出す", (stage) => {
    const markup = renderToStaticMarkup(
      <StartupMessage startup={{ kind: "installing", autoStart: true, stage }} />,
    );
    expect(markup).toContain(BOOT_STAGE_MESSAGES[stage]);
    expect(markup).not.toContain("npm install");
  });

  it("段階を知らせた実行環境だけ、待ち受けるまで開発サーバーの起動中にする", () => {
    expect(waitingServerLabel({ kind: "started", staged: true })).toBe(
      "開発サーバーを起動しています",
    );
    expect(waitingServerLabel({ kind: "started" })).toBe("サーバーの起動を待っています");
  });

  it.each([
    "packages-reset",
    "packages-reset-after-failure",
    "not-persisted",
    "not-persisted-previous",
    "not-persisted-browser",
  ] as const)("%s の知らせを出す", (bootNotice) => {
    function BootNoticeHarness() {
      useToolbarNotices({
        saveAlert: undefined,
        bootNotice,
        commandFailed: false,
        installFailed: false,
        installWarning: false,
        reloadNotice: undefined,
        resetFailed: false,
        failedPaths: [],
        restartWarning: undefined,
        versionChanged: false,
        narrowWidth: false,
        onRestart: () => undefined,
        onShowLog: () => undefined,
        onSave: () => undefined,
        onResetRequest: () => undefined,
      });
      return null;
    }
    render(
      <ToastProvider>
        <BootNoticeHarness />
        <NoticeCountButton testId="count" />
        <NoticePanel testIds={{ panel: "panel" }} />
        <ToastViewport />
      </ToastProvider>,
    );
    const count = screen.queryByTestId("count");
    const persisted = bootNotice.startsWith("not-persisted");
    expect(count !== null).toBe(persisted);
    if (count) {
      expect(count.textContent).toContain("パッケージは残りません");
      expect(count.textContent).not.toContain("未保存");
      fireEvent.click(count);
    }
    const shown = screen.getByTestId(persisted ? "panel" : "playground-code-packages-reset");
    expect(shown.textContent).toContain(BOOT_NOTICES[bootNotice].title);
    expect(shown.textContent).toContain(BOOT_NOTICES[bootNotice].message);
    cleanup();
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
