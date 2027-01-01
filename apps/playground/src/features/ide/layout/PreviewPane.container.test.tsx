// @vitest-environment jsdom
import { act, useReducer } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { ConsolePane } from "../devtools/ConsolePane.container";
import { fakeShellTerminal, fakeRuntime } from "../session/fake-session.adapter";
import { HttpDetailPane, HttpListPane } from "../devtools/HttpPane.container";
import {
  BOOTING_TITLE,
  NOT_STARTED_MESSAGE,
  NOT_STARTED_TITLE,
  bootFailureMessage,
} from "../session/messages.logic";
import { PreviewPane } from "../preview/PreviewPane.container";
import { PreviewViewsContext } from "../preview/usePreviewViews";
import { initialSelection, selectionReducer } from "../state/selection.logic";
import type { Startup, WorkspaceState } from "../session/session-state.logic";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function EmbeddedPanesHost({
  startup,
  workspace,
  onRestart,
  children,
}: {
  startup: Startup;
  workspace: WorkspaceState;
  onRestart?: (() => void) | undefined;
  children: React.ReactNode;
}) {
  const [selection, dispatch] = useReducer(
    selectionReducer,
    nodeDefaultProject.open,
    initialSelection,
  );
  return (
    <RuntimeContext
      value={{
        project: nodeDefaultProject,
        embedded: true,
        runtime: Promise.resolve({ kind: "idle" }),
        workspace: createStore(workspace),
        sqlQuery: createStore(""),
        setSqlQuery: () => undefined,
        sqlEditorStates: new Map(),
        sqlResets: createStore(0),
        startup: createStore(startup),
        onRestart,
      }}
    >
      <SelectionContext value={{ selection, dispatch }}>
        <PreviewViewsContext value={{ views: new Map(), setViews: () => {} }}>
          {children}
        </PreviewViewsContext>
      </SelectionContext>
    </RuntimeContext>
  );
}

describe("PreviewPane・ConsolePane・HttpPane（記事の埋め込み）", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const renderPanes = (
    startup: Startup,
    workspace: WorkspaceState,
    children: React.ReactNode,
    onRestart?: () => void,
  ) => {
    act(() => {
      root.render(
        <EmbeddedPanesHost onRestart={onRestart} startup={startup} workspace={workspace}>
          {children}
        </EmbeddedPanesHost>,
      );
    });
  };

  it("起動前のプレビューは未実行の題と本文を表示する", () => {
    renderPanes(
      { kind: "idle" },
      { log: createStore([]), terminal: fakeShellTerminal() },
      <PreviewPane />,
    );

    const notice = container.querySelector('[data-testid="playground-code-not-started"]');
    expect({
      title: notice?.textContent?.includes(NOT_STARTED_TITLE),
      message: notice?.textContent?.includes(NOT_STARTED_MESSAGE),
    }).toStrictEqual({ title: true, message: true });
  });

  it("起動途中のプレビューは起動の進みを表示する", () => {
    renderPanes(
      { kind: "installing", autoStart: false },
      { log: createStore([]), terminal: fakeShellTerminal() },
      <PreviewPane />,
    );

    const booting = container.querySelector('[data-testid="playground-code-booting"]');
    expect(booting?.textContent).toContain(BOOTING_TITLE);
  });

  it("npm install を上限で止めたプレビューは、再起動のボタンで再起動する", () => {
    const onRestart = vi.fn();
    renderPanes(
      { kind: "install-failed", timedOut: true },
      { log: createStore([]), terminal: fakeShellTerminal() },
      <PreviewPane />,
      onRestart,
    );

    const button = container.querySelector<HTMLButtonElement>(
      '[data-testid="playground-code-install-timeout-restart"]',
    );
    act(() => button?.click());

    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it("対応の判定が動かせないを返したとき、プレビューは理由と対応ブラウザを表示する", () => {
    renderPanes(
      { kind: "idle" },
      { log: createStore([]), terminal: fakeShellTerminal(), reason: "unsupported-engine" },
      <PreviewPane />,
    );

    expect({
      notStarted: container.querySelector('[data-testid="playground-code-not-started"]') !== null,
      title: container.textContent?.includes("プレビューを開けません"),
      reason: container.textContent?.includes(bootFailureMessage("unsupported-engine")),
    }).toStrictEqual({ notStarted: false, title: true, reason: true });
  });

  it.each<[string, React.ReactNode, string, string]>([
    ["コンソール", <ConsolePane key="console" />, "コンソール", "まだログがありません。"],
    ["通信の一覧", <HttpListPane key="list" />, "HTTP の流れ", "まだ通信がありません。"],
  ])("%sは、起動前には空の文を出し、起動途中には題だけを出す", (_, pane, title, empty) => {
    renderPanes({ kind: "idle" }, { log: createStore([]), terminal: fakeShellTerminal() }, pane);
    const idle = container.textContent?.includes(empty);
    renderPanes(
      { kind: "installing", autoStart: false },
      { log: createStore([]), terminal: fakeShellTerminal() },
      pane,
    );
    expect({ idle, installing: container.textContent }).toStrictEqual({
      idle: true,
      installing: title,
    });
  });

  it.each<[string, React.ReactNode, string]>([
    ["コンソール", <ConsolePane key="console" />, "コンソールを記録できません"],
    ["通信の一覧", <HttpListPane key="list" />, "ネットワークを記録できません"],
  ])("%sは、起動できないときは理由を出す", (_, pane, title) => {
    renderPanes(
      { kind: "idle" },
      { log: createStore([]), terminal: fakeShellTerminal(), reason: "not-isolated" },
      pane,
    );
    expect({
      title: container.textContent?.includes(title),
      reason: container.textContent?.includes(bootFailureMessage("not-isolated")),
    }).toStrictEqual({ title: true, reason: true });
  });

  it("通信の詳細は、起動を待つ間だけ通信を選ぶ案内を消し、起動に失敗するか終わると戻す", () => {
    const hint = "通信の詳細一覧から通信を選ぶと、ここに詳細を出します。";
    const render = (startup: Startup, workspace: Partial<WorkspaceState>) => {
      renderPanes(
        startup,
        { log: createStore([]), terminal: fakeShellTerminal(), ...workspace },
        <HttpDetailPane />,
      );
      return container.textContent;
    };

    expect({
      idle: render({ kind: "idle" }, {}),
      installing: render({ kind: "installing", autoStart: false }, {}),
      failed: render({ kind: "installing", autoStart: false }, { reason: "not-isolated" }),
      booted: render({ kind: "waiting-run" }, { runtime: fakeRuntime() }),
    }).toStrictEqual({ idle: hint, installing: "通信の詳細", failed: hint, booted: hint });
  });
});
