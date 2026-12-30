// @vitest-environment jsdom
import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { act, Suspense, useEffect, useReducer, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import {
  fakeNodeSession,
  fakeRuntime,
  fakeRuntimeFiles,
  fakeShellTerminal,
} from "../session/fake-session.adapter";
import type { NodeSession } from "../session/session.adapter";
import type { RuntimeResult, WorkspaceState } from "../session/session-state.logic";
import { initialSelection, selectionReducer } from "../state/selection.logic";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";
import { EditorPane } from "./EditorPane.container";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const emptyRects: DOMRect[] = [];
const emptyRectList: DOMRectList = {
  length: 0,
  item: () => null,
  [Symbol.iterator]: () => emptyRects.values(),
};
// constraint: jsdom は Range の寸法を持たず、CodeMirror が描画の後の計測で例外を投げる
Object.defineProperty(Range.prototype, "getClientRects", {
  configurable: true,
  value: () => emptyRectList,
});

const PATH = "server.js";
const BASE = "const port = 3000;\nstart(port);\nstop();";
const OTHER = "other.js";
const OTHER_BASE = "const other = 1;";
const project = {
  ...nodeDefaultProject,
  files: { [PATH]: BASE, [OTHER]: OTHER_BASE },
  open: PATH,
};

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

  let select: (path: string) => void;

  function Host({
    session,
    embedded = true,
    paneKey = "pane",
  }: {
    session: NodeSession;
    embedded?: boolean | undefined;
    paneKey?: string | undefined;
  }) {
    const [selection, dispatch] = useReducer(selectionReducer, project.open, initialSelection);
    useEffect(() => {
      select = (path) => dispatch({ type: "select-item", path, isFile: true });
    }, [dispatch]);
    const runtime = useSyncExternalStore(session.runtime.subscribe, session.runtime.getSnapshot);
    return (
      <RuntimeContext
        value={{
          project: session.project,
          embedded,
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
          <Suspense fallback={null}>
            <EditorPane key={paneKey} />
          </Suspense>
        </SelectionContext>
      </RuntimeContext>
    );
  }

  const runtimeFiles = (saved: Map<string, string>, paths: string[]) =>
    fakeRuntimeFiles({
      tree: createStore(paths.map((path) => ({ path, kind: "file" as const }))),
      read: async (path) => saved.get(path) ?? "",
      write: async (path, next) => {
        saved.set(path, next);
      },
    });

  async function open(content = BASE, overrides: Partial<NodeSession> = {}) {
    const saved = new Map([
      [PATH, content],
      [OTHER, OTHER_BASE],
      ["new.js", "a\nb"],
    ]);
    const files = runtimeFiles(saved, [...saved.keys()]);
    const session = fakeNodeSession({
      project,
      workspace: createStore<WorkspaceState>({
        log: createStore([]),
        terminal: fakeShellTerminal(),
        editorFiles: files,
      }),
      ...overrides,
    });
    await act(async () => root.render(<Host session={session} />));
    await settle();
    return { ...files, session };
  }

  const openFile = async (path: string) => {
    act(() => select(path));
    await settle();
  };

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
  const announced = () => container.querySelector("output")?.textContent;
  const inputFlags = () => ({
    readOnly: view().state.readOnly,
    editable: view().state.facet(EditorView.editable),
  });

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
      "変更前の行: const port = 3000;",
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
    expect(announced()).toBe("追加 0 行、変更 1 行、削除 1 行");
    expect(inputFlags()).toEqual({ readOnly: false, editable: true });

    press();
    expect(removedLines()).toEqual([]);
    expect(announced()).toBe("");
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

  const CHANGED = "const port = 4000;\nstart(port);";

  it("「差分」がオンで編集した中身と、保存した中身に、消えた行が入らない", async () => {
    const files = await open();
    await type(CHANGED);
    press();
    await type(`${CHANGED}\nlog();`);
    expect(removedLines().length).toBeGreaterThan(0);
    expect(view().state.doc.toString()).toBe(`${CHANGED}\nlog();`);
    expect(await files.read(PATH)).toBe(`${CHANGED}\nlog();`);
  });

  it("取り消すと、印とボタンが消える", async () => {
    await open();
    await type(CHANGED);
    act(() => void undo(view()));
    await settle();
    expect(view().state.doc.toString()).toBe(BASE);
    expect(signs()).toEqual([]);
    expect(button()).toBeNull();
  });

  it("元のコードに無いファイルは、全部の行を追加にする", async () => {
    await open();
    await openFile("new.js");
    expect(signs()).toEqual(["+", "+"]);
    expect(button()).not.toBeNull();

    press();
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    expect(announced()).toBe("");
    expect(inputFlags()).toEqual({ readOnly: false, editable: true });

    press();
    expect(announced()).toBe("");
  });

  it("ファイルを切り替えると、そのファイルの差分を出し、「差分」のオンを保つ", async () => {
    await open();
    await type(CHANGED);
    press();
    await openFile(OTHER);
    expect(signs()).toEqual([]);
    expect(button()).toBeNull();
    await openFile(PATH);
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    expect(removedLines().length).toBeGreaterThan(0);
  });

  it("初期の状態に戻すと、「差分」はオフになり、印が消える", async () => {
    const sqlResets = createStore(0);
    const { write } = await open(BASE, { sqlResets });
    await type(CHANGED);
    press();
    await act(async () => {
      await write(PATH, BASE);
      sqlResets.set(1);
    });
    await settle();
    expect(signs()).toEqual([]);
    await type(CHANGED);
    expect(button()?.getAttribute("aria-pressed")).toBe("false");
    expect(removedLines()).toEqual([]);
  });

  it("起動し直しても、「差分」はオンのまま", async () => {
    const running = (): Promise<RuntimeResult> => {
      const saved = new Map([[PATH, CHANGED]]);
      return Promise.resolve({
        kind: "running",
        runtime: fakeRuntime({ files: runtimeFiles(saved, [PATH]) }),
        log: createStore([]),
        terminal: fakeShellTerminal(),
      });
    };
    const runtime = createStore(running());
    const session = fakeNodeSession({ project, runtime });
    await act(async () => root.render(<Host embedded={false} session={session} />));
    await settle();
    press();
    const before = view();
    await act(async () => runtime.set(running()));
    await settle();
    expect(view()).not.toBe(before);
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    expect(removedLines().length).toBeGreaterThan(0);
  });

  it("エディタのペインを作り直しても、「差分」はオンのまま", async () => {
    const { session } = await open();
    await type(CHANGED);
    press();
    const before = view();
    await act(async () => root.render(<Host paneKey="rotated" session={session} />));
    await settle();
    expect(view()).not.toBe(before);
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    expect(removedLines().length).toBeGreaterThan(0);
  });

  it("オンのまま編集すると、件数の知らせを消す", async () => {
    await open();
    await type(CHANGED);
    press();
    expect(announced()).not.toBe("");
    await type(`${CHANGED}\nlog();`);
    expect(announced()).toBe("");
  });

  it("ファイルを切り替えると、件数の知らせを消す", async () => {
    await open();
    await type(CHANGED);
    press();
    expect(announced()).not.toBe("");
    await openFile(OTHER);
    expect(announced()).toBe("");
  });

  it("中身を読む前は、全部の行を削除として出さない", async () => {
    const files = fakeRuntimeFiles({
      tree: createStore([{ path: PATH, kind: "file" as const }]),
      read: () => new Promise<string>(() => undefined),
    });
    await open(BASE, {
      workspace: createStore<WorkspaceState>({
        log: createStore([]),
        terminal: fakeShellTerminal(),
        editorFiles: files,
      }),
    });
    expect(signs()).toEqual([]);
    expect(listed()).toEqual([]);
    expect(button()).toBeNull();
  });
});
