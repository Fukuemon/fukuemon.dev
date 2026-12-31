// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import type { BootOptions, NodeRuntime } from "@fukuemon/node-runtime";
import { ToastProvider } from "@fukuemon/ui";
import { act, useReducer, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { EditorPane } from "./EditorPane.container";
import { fakeRuntime, fakeRuntimeFiles } from "../session/fake-session.adapter";
import { initialSelection, selectionReducer } from "../state/selection.logic";
import { type NodeSession, createNodeSession } from "../session/session.adapter";
import { ProjectSaveProvider } from "../state/useProjectSave";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const memoryStorage = () => ({
  load: async () => ({ kind: "empty" as const }),
  save: async () => undefined,
  clear: async () => undefined,
});

function EmbeddedEditorHost({
  session,
  withSave = false,
}: {
  session: NodeSession;
  /** true のときは、手動の保存を配る。 */
  withSave?: boolean;
}) {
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
        {withSave ? (
          <ProjectSaveProvider embedded session={session}>
            <EditorPane />
          </ProjectSaveProvider>
        ) : (
          <EditorPane />
        )}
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

  it("「保存」を帯に置き、全部のタブを閉じても残す", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const session = createNodeSession({
      project: nodeDefaultProject,
      saved: { kind: "empty" },
      storage: memoryStorage(),
      embedded: true,
      boot: async () => fakeRuntime(),
      checkSupport: async () => ({ supported: true }),
    });
    await act(async () => {
      root.render(
        <ToastProvider>
          <EmbeddedEditorHost session={session} withSave />
        </ToastProvider>,
      );
    });
    await flushMicrotasks();
    const saveButton = () => container.querySelector("[data-testid=playground-code-save]");
    const closeButtons = () => [
      ...container.querySelectorAll<HTMLButtonElement>('button[aria-label$=" を閉じる"]'),
    ];
    const opened = { save: saveButton() !== null, tabs: closeButtons().length > 0 };

    while (closeButtons().length > 0) {
      await act(async () => closeButtons()[0]?.click());
    }

    expect({ opened, closed: { save: saveButton() !== null } }).toStrictEqual({
      opened: { save: true, tabs: true },
      closed: { save: true },
    });
  });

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
    expect({
      doc: view.state.doc.toString(),
      readOnly: view.state.readOnly,
      readOnlyLabel: container.textContent?.includes("読み取り専用"),
      boots: boot.mock.calls.length,
    }).toStrictEqual({
      doc: nodeDefaultProject.files["index.js"],
      readOnly: false,
      readOnlyLabel: false,
      boots: 0,
    });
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
      hasListened: () => true,
      listenedPorts: () => [3000],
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
    const sameDom = () => ({
      editor: container.querySelector(".cm-editor") === beforeEditor,
      content: container.querySelector(".cm-content") === beforeContent,
    });

    await act(async () => {
      view.dispatch({ changes: { from: 0, insert: "// booting\n" } });
    });
    await flushMicrotasks();
    const booting = { startup: session.startup.getSnapshot().kind, ...sameDom() };

    await act(async () => {
      finishBoot?.(runtime);
    });
    await flushMicrotasks();
    const booted = {
      runtime: session.workspace.getSnapshot().runtime !== undefined,
      ...sameDom(),
      written: filesMap.get(nodeDefaultProject.open)?.includes("// booting\n"),
    };

    await act(async () => {
      await session.reset();
    });
    await flushMicrotasks();
    expect({
      hadEditor: beforeEditor !== null,
      booting,
      booted,
      reset: { ...sameDom(), doc: editorView().view.state.doc.toString() },
    }).toStrictEqual({
      hadEditor: true,
      booting: { startup: "installing", editor: true, content: true },
      booted: { runtime: true, editor: true, content: true, written: true },
      reset: { editor: false, content: false, doc: nodeDefaultProject.files["index.js"] },
    });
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
    const opened = {
      reason: session.workspace.getSnapshot().reason,
      doc: view.state.doc.toString(),
      readOnly: view.state.readOnly,
      readOnlyLabel: container.textContent?.includes("読み取り専用"),
    };

    await act(async () => {
      content.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      view.dispatch({ changes: { from: 0, insert: "// offline edit\n" } });
    });
    await flushMicrotasks();
    expect({
      opened,
      edited: view.state.doc.toString().includes("// offline edit\n"),
      boots: boot.mock.calls.length,
    }).toStrictEqual({
      opened: {
        reason: "unsupported-engine",
        doc: nodeDefaultProject.files["index.js"],
        readOnly: false,
        readOnlyLabel: false,
      },
      edited: true,
      boots: 0,
    });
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
    const failed = { boots: boot.mock.calls.length, bootFailed: session.bootFailed.getSnapshot() };

    await act(async () => {
      content.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      view.dispatch({ changes: { from: 0, insert: "// after failure\n" } });
    });
    await flushMicrotasks();
    expect({
      failed,
      boots: boot.mock.calls.length,
      edited: view.state.doc.toString().includes("// after failure\n"),
    }).toStrictEqual({ failed: { boots: 1, bootFailed: true }, boots: 1, edited: true });
  });
});
