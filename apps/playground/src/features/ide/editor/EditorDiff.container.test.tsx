// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import { act, useReducer, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import {
  fakeNodeSession,
  fakeRuntimeFiles,
  fakeShellTerminal,
} from "../session/fake-session.adapter";
import type { NodeSession } from "../session/session.adapter";
import type { WorkspaceState } from "../session/session-state.logic";
import { initialSelection, selectionReducer } from "../state/selection.logic";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";
import { EditorPane } from "./EditorPane.container";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const PATH = "server.js";
const BASE = "const port = 3000;\nstart(port);\nstop();";
const project = { ...nodeDefaultProject, files: { [PATH]: BASE }, open: PATH };

describe("EditorPane の差分", () => {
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

  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

  function Host({ session }: { session: NodeSession }) {
    const [selection, dispatch] = useReducer(selectionReducer, project.open, initialSelection);
    const runtime = useSyncExternalStore(session.runtime.subscribe, session.runtime.getSnapshot);
    return (
      <RuntimeContext
        value={{
          project: session.project,
          embedded: true,
          runtime,
          workspace: session.workspace,
          start: session.start,
          sqlQuery: session.sqlQuery,
          setSqlQuery: session.setSqlQuery,
          sqlEditorStates: new Map(),
          sqlResets: session.sqlResets,
          startup: session.startup,
          installWarning: session.installWarning,
        }}
      >
        <SelectionContext value={{ selection, dispatch }}>
          <EditorPane />
        </SelectionContext>
      </RuntimeContext>
    );
  }

  async function open(content = BASE) {
    let saved = content;
    const files = fakeRuntimeFiles({
      tree: createStore([{ path: PATH, kind: "file" as const }]),
      read: async () => saved,
      write: async (_path, next) => {
        saved = next;
      },
    });
    const session = fakeNodeSession({
      project,
      workspace: createStore<WorkspaceState>({
        log: createStore([]),
        terminal: fakeShellTerminal(),
        editorFiles: files,
      }),
    });
    await act(async () => root.render(<Host session={session} />));
    await settle();
    return files;
  }

  const view = () => {
    const content = container.querySelector<HTMLElement>(".cm-content");
    const found = content && EditorView.findFromDOM(content);
    if (!found) throw new Error("EditorView が無い");
    return found;
  };
  const type = async (text: string) => {
    act(() => view().dispatch({ changes: { from: 0, to: view().state.doc.length, insert: text } }));
    await settle();
  };
  const button = () =>
    container.querySelector<HTMLButtonElement>('[data-testid="playground-code-diff"]');
  const press = () => act(() => button()?.click());
  // constraint: 先頭の要素は、幅を決めるための見えない印である
  const signs = () =>
    [...container.querySelectorAll(".cm-diffGutter .cm-gutterElement")]
      .filter((element) => element.getAttribute("style")?.includes("visibility: hidden") !== true)
      .map((element) => element.textContent)
      .filter((text) => text !== "");
  const listed = () =>
    [...container.querySelectorAll('[aria-label="元のコードとの差分"] li')].map(
      (item) => item.textContent,
    );
  const removedLines = () =>
    [...container.querySelectorAll(".cm-removedLine")].map((line) => line.textContent);

  it("元のコードのままのときは、印もボタンも出さない", async () => {
    await open();
    expect(signs()).toEqual([]);
    expect(button()).toBeNull();
  });

  it("追加、変更、削除を左端の印と読み上げの一覧で区別する", async () => {
    await open();
    await type("const port = 4000;\nstart(port);\nlog();");
    expect(signs()).toEqual(["~", "+−"]);
    expect(listed()).toEqual([
      "削除した行: const port = 3000;",
      "変更した行、1 行目: const port = 4000;",
      "削除した行: stop();",
      "追加した行、3 行目: log();",
    ]);
  });

  it("「差分」を押すと消えた行を並べ、件数を知らせ、もう一度押すと消す", async () => {
    await open();
    await type("const port = 4000;\nstart(port);");
    expect(button()?.getAttribute("aria-pressed")).toBe("false");
    expect(removedLines()).toEqual([]);

    press();
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    expect(removedLines()).toEqual(["const port = 3000;", "stop();"]);
    expect(container.querySelector("output")?.textContent).toBe("追加 0 行、変更 1 行、削除 1 行");

    press();
    expect(removedLines()).toEqual([]);
  });

  it("保存しても印が残り、元に戻すと印もボタンも消える", async () => {
    const files = await open();
    await type(`${BASE}\nlog();`);
    expect(await files.read(PATH)).toBe(`${BASE}\nlog();`);
    expect(signs()).toEqual(["+"]);

    await type(BASE);
    expect(signs()).toEqual([]);
    expect(button()).toBeNull();
  });

  it("開いたときに中身が書き換わっていれば、読んだ後に印を出す", async () => {
    await open(`${BASE}\nlog();`);
    expect(signs()).toEqual(["+"]);
    expect(button()).not.toBeNull();
  });
});
