// @vitest-environment jsdom
import { act, useReducer } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../domain/project/defaults";
import { createStore } from "../../shared/store/store";
import { ConsolePane } from "./ConsolePane.container";
import { fakeLogTerminal } from "./fake-session.adapter";
import { HttpDetailPane, HttpListPane } from "./HttpPane.container";
import {
  BOOTING_TITLE,
  NOT_STARTED_MESSAGE,
  NOT_STARTED_TITLE,
  bootFailureMessage,
} from "./messages.logic";
import { PreviewPane } from "./PreviewPane.container";
import { initialSelection, selectionReducer } from "./selection.logic";
import type { Startup, WorkspaceState } from "./session-state.logic";
import { RuntimeContext, SelectionContext } from "./useRuntimeContext";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function EmbeddedPanesHost({
  startup,
  workspace,
  children,
}: {
  startup: Startup;
  workspace: WorkspaceState;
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
        installWarning: { shown: createStore(false), read: () => undefined },
      }}
    >
      <SelectionContext value={{ selection, dispatch }}>{children}</SelectionContext>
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

  const renderPanes = (startup: Startup, workspace: WorkspaceState, children: React.ReactNode) => {
    act(() => {
      root.render(
        <EmbeddedPanesHost startup={startup} workspace={workspace}>
          {children}
        </EmbeddedPanesHost>,
      );
    });
  };

  it("起動前のプレビューは未実行の題と本文を表示する", () => {
    renderPanes({ kind: "idle" }, { log: fakeLogTerminal() }, <PreviewPane />);

    const notice = container.querySelector('[data-testid="playground-code-not-started"]');
    expect(notice?.textContent).toContain(NOT_STARTED_TITLE);
    expect(notice?.textContent).toContain(NOT_STARTED_MESSAGE);
  });

  it("起動途中のプレビューは起動の進みを表示する", () => {
    renderPanes(
      { kind: "installing", autoStart: false },
      { log: fakeLogTerminal() },
      <PreviewPane />,
    );

    const booting = container.querySelector('[data-testid="playground-code-booting"]');
    expect(booting?.textContent).toContain(BOOTING_TITLE);
  });

  it("対応の判定が動かせないを返したとき、プレビューは理由と対応ブラウザを表示する", () => {
    renderPanes(
      { kind: "idle" },
      { log: fakeLogTerminal(), reason: "unsupported-engine" },
      <PreviewPane />,
    );

    expect(container.querySelector('[data-testid="playground-code-not-started"]')).toBeNull();
    expect(container.textContent).toContain("プレビューを開けません");
    expect(container.textContent).toContain(bootFailureMessage("unsupported-engine"));
  });

  it("コンソールとネットワークは起動前には空の表示、起動途中には読み込み中の表示、起動不可には理由を出す", () => {
    const panes = (
      <>
        <ConsolePane />
        <HttpListPane />
        <HttpDetailPane />
      </>
    );

    renderPanes({ kind: "idle" }, { log: fakeLogTerminal() }, panes);
    expect(container.textContent).toContain("まだログがありません。");
    expect(container.textContent).toContain("まだ通信がありません。");

    renderPanes({ kind: "installing", autoStart: false }, { log: fakeLogTerminal() }, panes);
    expect(container.textContent).not.toContain("まだログがありません。");
    expect(container.textContent).not.toContain("まだ通信がありません。");

    renderPanes({ kind: "idle" }, { log: fakeLogTerminal(), reason: "not-isolated" }, panes);
    expect(container.textContent).toContain("コンソールを記録できません");
    expect(container.textContent).toContain("ネットワークを記録できません");
    expect(container.textContent).toContain(bootFailureMessage("not-isolated"));
  });
});
