// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import type { BootOptions, NodeRuntime } from "@fukuemon/node-runtime";
import { act, useReducer, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../domain/project/defaults";
import { createStore } from "../../shared/store/store";
import { EditorPane } from "./EditorPane.container";
import { fakeRuntime, fakeRuntimeFiles } from "./fake-session.adapter";
import { initialSelection, selectionReducer } from "./selection.logic";
import { type NodeSession, createNodeSession } from "./session.adapter";
import { RuntimeContext, SelectionContext } from "./useRuntimeContext";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const memoryStorage = () => ({
  load: async () => ({ kind: "empty" as const }),
  save: async () => undefined,
  clear: async () => undefined,
});

function EmbeddedEditorHost({ session }: { session: NodeSession }) {
  const [selection, dispatch] = useReducer(
    selectionReducer,
    session.project.open,
    initialSelection,
  );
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

const flushMicrotasks = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("EditorPane（記事の埋め込み）", () => {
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
    vi.restoreAllMocks();
  });

  const renderHost = async (session: NodeSession) => {
    await act(async () => {
      root.render(<EmbeddedEditorHost session={session} />);
    });
    await flushMicrotasks();
  };

  const editorView = () => {
    const content = container.querySelector<HTMLElement>(".cm-content");
    if (!content) throw new Error(".cm-content が無い");
    const view = EditorView.findFromDOM(content);
    if (!view) throw new Error("EditorView が無い");
    return { content, view };
  };

  it("起動の前に初期ファイルのコードを表示し、読み取り専用を出さずに編集できる", async () => {
    const boot = vi.fn(async (_options: BootOptions) => fakeRuntime());
    const session = createNodeSession({
      project: nodeDefaultProject,
      saved: { kind: "empty" },
      storage: memoryStorage(),
      embedded: true,
      boot,
      checkSupport: async () => ({ supported: true }),
    });
    await renderHost(session);

    const { view } = editorView();
    expect(view.state.doc.toString()).toBe(nodeDefaultProject.files["index.js"]);
    expect(view.state.readOnly).toBe(false);
    expect(container.textContent).not.toContain("読み取り専用");
    expect(boot).not.toHaveBeenCalled();
  });

  it("起動前から起動後への切り替えの前後で、エディタの DOM の要素が同じであり、初期の状態に戻すと作り直す", async () => {
    let finishBoot: ((runtime: NodeRuntime) => void) | undefined;
    let bootCalls = 0;
    const filesMap = new Map<string, string>(Object.entries(nodeDefaultProject.files));
    const runtimeFiles = fakeRuntimeFiles({
      tree: createStore(
        Object.keys(nodeDefaultProject.files).map((path) => ({ path, kind: "file" as const })),
      ),
      read: async (path) => filesMap.get(path) ?? "",
      write: async (path, contents) => {
        filesMap.set(path, contents);
      },
      readAll: async () =>
        [...filesMap.entries()].map(([path, text]) => ({
          path,
          kind: "file" as const,
          size: text.length,
          text,
        })),
    });
    const fakeProcess = {
      id: "p1",
      output: { read: () => "", subscribe: () => () => undefined },
      exit: Promise.resolve(0),
      write: () => undefined,
      resize: () => undefined,
      kill: () => undefined,
    };
    const runtime = fakeRuntime({
      files: runtimeFiles,
      processes: {
        list: createStore([]),
        get: () => undefined,
        start: async () => fakeProcess,
        startShell: async () => fakeProcess,
      },
    });
    const boot = vi.fn((options: BootOptions) => {
      bootCalls += 1;
      if (bootCalls === 1) {
        return new Promise<NodeRuntime>((resolve) => {
          finishBoot = resolve;
        });
      }
      filesMap.clear();
      for (const [path, contents] of Object.entries(options.files)) filesMap.set(path, contents);
      return Promise.resolve(runtime);
    });
    const session = createNodeSession({
      project: nodeDefaultProject,
      saved: { kind: "empty" },
      storage: memoryStorage(),
      embedded: true,
      boot,
      checkSupport: async () => ({ supported: true }),
    });
    await renderHost(session);

    const beforeEditor = container.querySelector(".cm-editor");
    const { content: beforeContent, view } = editorView();
    expect(beforeEditor).not.toBeNull();

    await act(async () => {
      view.dispatch({ changes: { from: 0, insert: "// booting\n" } });
    });
    await flushMicrotasks();
    expect(session.startup.getSnapshot().kind).toBe("installing");
    expect(container.querySelector(".cm-editor")).toBe(beforeEditor);
    expect(container.querySelector(".cm-content")).toBe(beforeContent);

    await act(async () => {
      finishBoot?.(runtime);
    });
    await flushMicrotasks();
    expect(session.workspace.getSnapshot().runtime).toBeDefined();
    expect(container.querySelector(".cm-editor")).toBe(beforeEditor);
    expect(container.querySelector(".cm-content")).toBe(beforeContent);
    expect(filesMap.get(nodeDefaultProject.open)).toContain("// booting\n");

    await act(async () => {
      await session.reset();
    });
    await flushMicrotasks();
    expect(container.querySelector(".cm-editor")).not.toBe(beforeEditor);
    expect(editorView().view.state.doc.toString()).toBe(nodeDefaultProject.files["index.js"]);
  });

  it("対応の判定が動かせないを返したときもコードを表示して書き換えられ、起動しない", async () => {
    const boot = vi.fn(async (_options: BootOptions) => fakeRuntime());
    const session = createNodeSession({
      project: nodeDefaultProject,
      saved: { kind: "empty" },
      storage: memoryStorage(),
      embedded: true,
      boot,
      checkSupport: async () => ({ supported: false, reason: "unsupported-engine" }),
    });
    await renderHost(session);

    const { content, view } = editorView();
    expect(session.workspace.getSnapshot().reason).toBe("unsupported-engine");
    expect(view.state.doc.toString()).toBe(nodeDefaultProject.files["index.js"]);
    expect(view.state.readOnly).toBe(false);
    expect(container.textContent).not.toContain("読み取り専用");

    await act(async () => {
      content.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      view.dispatch({ changes: { from: 0, insert: "// offline edit\n" } });
    });
    await flushMicrotasks();
    expect(view.state.doc.toString()).toContain("// offline edit\n");
    expect(boot).not.toHaveBeenCalled();
  });

  it("起動に失敗した後は、エディタの click と入力で起動し直さない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const boot = vi.fn(async (_options: BootOptions): Promise<NodeRuntime> => {
      throw new Error("boot failed");
    });
    const session = createNodeSession({
      project: nodeDefaultProject,
      saved: { kind: "empty" },
      storage: memoryStorage(),
      embedded: true,
      boot,
      checkSupport: async () => ({ supported: true }),
    });
    await renderHost(session);

    const { content, view } = editorView();
    await act(async () => {
      content.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flushMicrotasks();
    expect(boot).toHaveBeenCalledTimes(1);
    expect(session.bootFailed.getSnapshot()).toBe(true);

    await act(async () => {
      content.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      view.dispatch({ changes: { from: 0, insert: "// after failure\n" } });
    });
    await flushMicrotasks();
    expect(boot).toHaveBeenCalledTimes(1);
    expect(view.state.doc.toString()).toContain("// after failure\n");
  });
});
