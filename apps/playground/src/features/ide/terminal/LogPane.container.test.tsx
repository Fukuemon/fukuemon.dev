// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { fakeShellTerminal } from "../session/fake-session.adapter";
import type { Startup, WorkspaceState } from "../session/session-state.logic";
import { RuntimeContext } from "../state/useRuntimeContext";
import { LogPane, logFallback } from "./LogPane.container";

afterEach(cleanup);

/** reason を渡すと、実行環境の起動に失敗した状態で描く。 */
const show = (reason?: WorkspaceState["reason"]) =>
  render(
    <RuntimeContext
      value={{
        project: nodeDefaultProject,
        embedded: true,
        runtime: Promise.resolve({ kind: "idle" }),
        workspace: createStore<WorkspaceState>({
          log: createStore([]),
          terminal: fakeShellTerminal({ write: () => undefined }),
          ...(reason && { reason }),
        }),
        sqlQuery: createStore(""),
        setSqlQuery: () => undefined,
        sqlEditorStates: new Map(),
        sqlResets: createStore(0),
        startup: createStore<Startup>({ kind: "started" }),
        installWarning: { shown: createStore(false), read: () => undefined },
      }}
    >
      <LogPane />
    </RuntimeContext>,
  );

describe("LogPane", () => {
  it("読み込みを待つ間も、読み上げの領域の名前を「ログ」にする", () => {
    render(logFallback);

    expect(screen.queryByRole("region", { name: "ログ" })).not.toBeNull();
  });

  it("読み上げの領域の名前を「ログ」にする", () => {
    vi.stubGlobal("ResizeObserver", function () {
      return { observe() {}, disconnect() {} };
    });

    show();

    expect(screen.queryByRole("region", { name: "ログ" })).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it("実行環境の起動に失敗したときは、領域の名前を保ったまま、「ログを開けません」の見出しと理由を出す", () => {
    show("failed");

    expect([
      screen.queryByRole("region", { name: "ログ" }) !== null,
      screen.queryByText("ログを開けません") !== null,
      screen.queryByText(/実行環境を起動できませんでした。/) !== null,
    ]).toStrictEqual([true, true, true]);
  });
});
