import "../../../playground.css";

import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import type { NodeRuntime } from "@fukuemon/node-runtime";
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { htmlElement } from "../../../shared/lib/present.logic";
import { createStore } from "../../../shared/store/store";
import {
  fakeRuntime,
  fakeRuntimeFiles,
  fakeWorkerSqlDatabase,
} from "../session/fake-session.adapter";
import { createNodeSession } from "../session/session.adapter";
import { NodeLayout } from "./NodeLayout.container";

let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  root?.unmount();
  container?.remove();
});

/** 渡されたファイルを持つ、偽物の実行環境。 */
const runtimeOf = (files: Readonly<Record<string, string>>) => {
  const contents = new Map(Object.entries(files));
  const exited = {
    id: "p",
    output: { read: () => "", subscribe: () => () => undefined },
    exit: Promise.resolve(0),
    write: () => undefined,
    resize: () => undefined,
    kill: () => undefined,
    hasListened: () => true,
    listenedPorts: () => [3000],
  };
  const runtime = fakeRuntime({
    files: fakeRuntimeFiles({
      tree: createStore([...contents.keys()].map((path) => ({ path, kind: "file" as const }))),
      read: async (path) => contents.get(path) ?? "",
      write: async (path, text) => void contents.set(path, String(text)),
      readAll: async () =>
        [...contents].map(([path, text]) => ({
          path,
          kind: "file" as const,
          size: text.length,
          text,
        })),
    }),
    processes: {
      list: createStore([]),
      get: () => undefined,
      start: async () => exited,
      // constraint: 終わるシェルは起動し直され続ける
      startShell: async () => ({ ...exited, exit: new Promise<number>(() => undefined) }),
    },
  });
  return { runtime, contents };
};

/** 2 度目の起動を release まで終わらせない画面を開き、確定待ちを始める。 */
const open = async (beforeStart: () => Promise<void> = async () => undefined) => {
  await page.viewport(1280, 800);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const booted: ReturnType<typeof runtimeOf>[] = [];
  let boots = 0;
  const run = vi.fn(async () => ({ results: [], ms: 0 }));
  const session = createNodeSession({
    project: { ...nodeDefaultProject, database: true },
    saved: { kind: "empty" },
    storage: {
      load: async () => ({ kind: "empty" as const }),
      save: async () => undefined,
      clear: async () => undefined,
    },
    boot: async ({ files }): Promise<NodeRuntime> => {
      boots += 1;
      if (boots > 1) await gate;
      const next = runtimeOf(files);
      booted.push(next);
      return next.runtime;
    },
    createDatabase: () => fakeWorkerSqlDatabase({ run, probe: async () => ["10", "f"] }),
    bridge: { register: () => () => undefined, ready: async () => undefined, dispose: () => {} },
  });
  // constraint: 起動の Promise の解決と打鍵の更新を、act を通さずに描かせる
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  root.render(
    <ToastProvider>
      <NodeLayout
        embedded={false}
        panes={{ node: true, sql: true }}
        selection={parseRuntimes("?runtimes=sql,node")}
        session={session}
      />
      <ToastViewport />
    </ToastProvider>,
  );
  const input = (label: string) =>
    document.querySelector<HTMLElement>(`.cm-content[aria-label="${label}"]`);
  const file = nodeDefaultProject.open;
  await expect.poll(() => input(file)?.getAttribute("aria-readonly") ?? "false").toBe("false");
  await expect.poll(() => input("SQL")).not.toBeNull();
  await beforeStart();
  session.pendingReset.start();
  await expect.poll(() => session.pendingReset.files.getSnapshot()).toBeDefined();
  const state = () => session.pendingReset.state.getSnapshot();
  return { session, release: () => release(), booted, input, file, state, run };
};

const TYPED = "abcdefghijklmnopqrstuvwxyz";

describe("単独の画面の、確定の起動し直しの間の入力", () => {
  it.each(["エディタ", "SQL の欄"])(
    "%sに続けて打った文字は、表示が替わる瞬間も含めて全て残る",
    async (target) => {
      const screen = await open();
      const label = target === "エディタ" ? screen.file : "SQL";
      await userEvent.click(htmlElement(screen.input(label)));

      await userEvent.keyboard(TYPED.slice(0, 6));
      await expect.poll(screen.state).toBe("committing");
      await userEvent.keyboard(TYPED.slice(6, 10));
      const typing = userEvent.keyboard(TYPED.slice(10));
      screen.release();
      await typing;
      await expect.poll(screen.state).toBe("none");

      const text = () =>
        label === "SQL"
          ? screen.session.sqlQuery.getSnapshot()
          : screen.booted.at(-1)?.contents.get(screen.file);
      await expect.poll(text).toContain(TYPED);
      await expect.poll(() => screen.input(label)?.textContent).toContain(TYPED);
      expect(document.activeElement).toBe(screen.input(label));
    },
  );

  it("確定の途中に作り直した SQL の欄は、元に戻す操作で戻す前の SQL を出さない", async () => {
    const sqlInput = () => document.querySelector<HTMLElement>('.cm-content[aria-label="SQL"]');
    const screen = await open(async () => {
      await userEvent.click(htmlElement(sqlInput()));
      await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}select 42;");
      // constraint: 元に戻す操作は 500ms 以内の変更を 1 回にまとめるので、戻すときの変更と分ける
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    void screen.session.pendingReset.commit();
    await expect.poll(() => screen.session.sqlResets.getSnapshot()).toBe(1);
    const before = sqlInput();
    await page.viewport(400, 800);
    await expect.poll(() => sqlInput() !== before && sqlInput() !== null).toBe(true);
    screen.release();
    await expect.poll(screen.state).toBe("none");

    const element = sqlInput()?.closest<HTMLElement>(".cm-editor");
    const view = element && EditorView.findFromDOM(element);
    if (!view) throw new Error("入力欄が無い");
    undo(view);

    expect(view.state.doc.toString()).not.toContain("select 42;");
  });

  it("確定の途中に実行すると、知らせを出して実行しない", async () => {
    const screen = await open();
    void screen.session.pendingReset.commit();
    await expect.poll(screen.state).toBe("committing");

    await userEvent.click(htmlElement(document.querySelector('.cm-content[aria-label="SQL"]')));
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");

    const notice = () => document.querySelector('[data-testid="playground-code-resetting"]');
    await expect.poll(() => notice()?.textContent ?? "").toContain("初期の状態に戻しています");
    expect(screen.run).not.toHaveBeenCalled();
    screen.release();
    await expect.poll(screen.state).toBe("none");
    await expect.poll(notice).toBeNull();
  });

  it("文字を打たずに保存のショートカットで確定しても、エディタにフォーカスが残る", async () => {
    const screen = await open();
    await userEvent.click(htmlElement(screen.input(screen.file)));

    await userEvent.keyboard("{ControlOrMeta>}s{/ControlOrMeta}");
    await expect.poll(screen.state).toBe("committing");
    // constraint: 隠れた要素のフォーカスは次の描画で外れるので、起動の間に描画を挟んでから確かめる
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(document.activeElement).toBe(screen.input(screen.file));
    screen.release();
    await expect.poll(screen.state).toBe("none");

    await expect.poll(() => document.activeElement).toBe(screen.input(screen.file));
  });
});
