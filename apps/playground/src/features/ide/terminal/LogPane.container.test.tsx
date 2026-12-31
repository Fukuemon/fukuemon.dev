// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { fakeShellTerminal } from "../session/fake-session.adapter";
import type { Startup, WorkspaceState } from "../session/session-state.logic";
import { RuntimeContext } from "../state/useRuntimeContext";
import { LogPane } from "./LogPane.container";

afterEach(cleanup);

describe("LogPane", () => {
  it("実行環境の起動に失敗したときは、「ログを開けません」の見出しと理由を出す", () => {
    render(
      <RuntimeContext
        value={{
          project: nodeDefaultProject,
          embedded: true,
          runtime: Promise.resolve({ kind: "idle" }),
          workspace: createStore<WorkspaceState>({
            log: createStore([]),
            terminal: fakeShellTerminal({ write: () => undefined }),
            reason: "failed",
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

    expect([
      screen.queryByText("ログを開けません") !== null,
      screen.queryByText(/実行環境を起動できませんでした。/) !== null,
    ]).toStrictEqual([true, true]);
  });
});
