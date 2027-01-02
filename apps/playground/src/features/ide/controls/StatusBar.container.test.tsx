// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { fakeRuntimeFiles } from "../session/fake-session.adapter";
import {
  type Selection,
  type SelectionAction,
  initialSelection,
  selectionReducer,
} from "../state/selection.logic";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";
import { StatusBar } from "./StatusBar.container";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** paths があるときだけ、ファイルのツリーを読めた状態にする。起動の Promise は解決しない。 */
function renderStatusBar(
  open: string,
  paths: readonly string[] | undefined,
  actions: readonly SelectionAction[] = [],
) {
  const files =
    paths &&
    fakeRuntimeFiles({
      tree: createStore(paths.map((path) => ({ path, kind: "file" as const }))),
    });
  const initial: Selection = actions.reduce(selectionReducer, initialSelection(open));
  function Host() {
    const [selection, dispatch] = useReducer(selectionReducer, initial);
    return (
      <RuntimeContext
        value={{
          project: nodeDefaultProject,
          runtime: new Promise(() => undefined),
          workspace: createStore({
            log: createStore([]),
            terminal: {
              output: { read: () => "", subscribe: () => () => undefined },
              write: () => undefined,
              resize: () => undefined,
            },
            ...(files && { files }),
          }),
          sqlQuery: createStore(""),
          setSqlQuery: () => undefined,
          sqlEditorStates: new Map(),
          sqlResets: createStore(0),
          startup: createStore({ kind: "idle" as const }),
        }}
      >
        <SelectionContext value={{ selection, dispatch }}>
          <StatusBar details embedded={false} />
        </SelectionContext>
      </RuntimeContext>
    );
  }
  const { container } = render(<Host />);
  return [...container.querySelectorAll("[data-element=ステータスバー] span")].map(
    (element) => element.textContent,
  );
}

describe("ステータスバーの言語の名前", () => {
  it("前の版の保存を開いて何も開いていないときは、出さない", () => {
    expect(renderStatusBar("src/App.tsx", ["src/App.jsx", "src/main.jsx"])).toStrictEqual([]);
  });

  it("全てのタブを閉じたときは、出さない", () => {
    expect(
      renderStatusBar("src/App.tsx", ["src/App.tsx"], [{ type: "close-tab", path: "src/App.tsx" }]),
    ).toStrictEqual([]);
  });

  it("ファイルを 1 つ開いたときは、そのファイルの言語の名前を出す", () => {
    expect(
      renderStatusBar(
        "src/App.tsx",
        ["src/App.jsx"],
        [{ type: "select-item", path: "src/App.jsx", isFile: true }],
      ),
    ).toStrictEqual(["JavaScript React"]);
  });

  it("起動の直後で、ファイルのツリーを読む前は、開くファイルの言語の名前を出す", () => {
    expect(renderStatusBar("src/App.tsx", undefined)).toStrictEqual(["TypeScript React"]);
  });
});
