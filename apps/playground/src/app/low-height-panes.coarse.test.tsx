import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  fakeRuntime,
  fakeRuntimeFiles,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../features/ide/session/fake-session.adapter";
import { fakeSqlSession } from "../features/sql-client/fake-session.adapter";
import { articleLink } from "../infrastructure/article-link/article-connection";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode, renderSql } from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const LONG_SOURCE = Array.from({ length: 60 }, (_, line) => `// line ${line}`).join("\n");
const OUTPUT = `${Array.from({ length: 60 }, (_, line) => `added package ${line}`).join("\r\n")}\r\n$ `;

/** 長いファイルを開き、端末が出力で埋まるセッション。 */
const longSession = () => {
  const files = fakeRuntimeFiles({
    tree: createStore([{ path: "index.ts", kind: "file" as const }]),
    read: async () => LONG_SOURCE,
  });
  return nodeSession({
    runtime: createStore(
      Promise.resolve({
        kind: "running" as const,
        runtime: fakeRuntime({ files }),
        log: createStore([]),
        terminal: fakeShellTerminal({
          output: { read: () => OUTPUT, subscribe: () => () => {} },
        }),
      }),
    ),
  });
};

/** 祖先の切り抜きを反映した、要素の見える上端と下端。 */
const visibleSpan = (element: Element) => {
  let { top, bottom } = element.getBoundingClientRect();
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflowY === "visible") continue;
    const clip = parent.getBoundingClientRect();
    top = Math.max(top, clip.top);
    bottom = Math.min(bottom, clip.bottom);
  }
  return { top, bottom: Math.min(bottom, window.innerHeight) };
};

/** 全体が見えている、文字のある端末の行の数。 */
const visibleTerminalRows = () =>
  [...document.querySelectorAll(".xterm-rows > div")].filter((row) => {
    const { height } = row.getBoundingClientRect();
    const span = visibleSpan(row);
    return row.textContent.trim() !== "" && height > 0 && span.bottom - span.top >= height - 0.5;
  }).length;

const separatorValue = () =>
  screen.getByRole("separator", { name: "ターミナルの高さ" }).getAttribute("aria-valuenow");

const open = async (height: number, embedded: boolean) => {
  await page.viewport(1024, height);
  await renderNode({ session: longSession(), embedded });
  fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
  await screen.findByTestId("playground-code-terminal-keys");
  await waitFor(() => expect(document.querySelector(".cm-editor")).not.toBeNull());
  await document.fonts.ready;
};

describe.each([false, true])("幅 1024 の触る端末（埋め込み %s）", (embedded) => {
  it("高さ 500 は、端末の文字が 2 行以上と補助のキーと、エディタのカーソルの行が見える", async () => {
    await open(500, embedded);
    expect(matchMedia("(pointer: coarse)").matches).toBe(true);
    const editor = document.querySelector<HTMLElement>(".cm-editor");
    const view = editor && EditorView.findFromDOM(editor);
    if (!view) throw new Error("エディタが無い");
    act(() => {
      view.focus();
      view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true });
    });

    await waitFor(() => {
      const keys = byId("terminal-keys");
      const span = visibleSpan(keys);
      const line = document.querySelector(".cm-activeLine");
      if (!line) throw new Error("カーソルの行が無い");
      const lineSpan = visibleSpan(line);
      expect({
        separator: separatorValue(),
        twoRows: visibleTerminalRows() >= 2,
        keysWhole: span.bottom - span.top >= keys.getBoundingClientRect().height - 0.5,
        keysAboveBar:
          keys.getBoundingClientRect().bottom <=
          byId("status-bar").getBoundingClientRect().top + 0.5,
        cursorLine: lineSpan.bottom - lineSpan.top >= line.getBoundingClientRect().height - 0.5,
      }).toStrictEqual({
        separator: "30",
        twoRows: true,
        keysWhole: true,
        keysAboveBar: true,
        cursorLine: true,
      });
    });
  });

  it("高さ 669 は、仕切りを 30% で開き、端末の文字が 2 行以上見える", async () => {
    await open(669, embedded);
    await waitFor(() => {
      expect({ separator: separatorValue(), twoRows: visibleTerminalRows() >= 2 }).toStrictEqual({
        separator: "30",
        twoRows: true,
      });
    });
  });

  it("高さ 720 は、仕切りを 58% で開き、端末の文字が 2 行以上見える", async () => {
    await open(720, embedded);
    await waitFor(() => {
      expect({ separator: separatorValue(), twoRows: visibleTerminalRows() >= 2 }).toStrictEqual({
        separator: "58",
        twoRows: true,
      });
    });
  });
});

describe("記事と接続した、幅 666 の触る端末の上下の配置", () => {
  it.each([500, 668, 700])(
    "高さ %d は、補助のキーの行の全体と、端末の文字が 2 行以上見える",
    async (height) => {
      await page.viewport(666, height);
      await renderNode({ session: longSession(), embedded: true, projectId: "intro/node" });
      await act(async () => {
        articleLink.receive({ type: "connect", version: 1, controlsPanes: false });
      });
      fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
      await screen.findByTestId("playground-code-terminal-keys");
      await document.fonts.ready;

      await waitFor(() => {
        const keys = byId("terminal-keys");
        const span = visibleSpan(keys);
        expect({
          twoRows: visibleTerminalRows() >= 2,
          keysWhole: span.bottom - span.top >= keys.getBoundingClientRect().height - 0.5,
        }).toStrictEqual({ twoRows: true, keysWhole: true });
      });
    },
  );
});

describe("記事がペインを切り替える、幅 390 の低い枠", () => {
  const connect = () =>
    act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes: true });
    });
  const show = (pane: "editor" | "terminal") =>
    act(async () => {
      articleLink.receive({ type: "show-pane", version: 1, pane, focus: false });
    });
  const endsAboveBottom = (id: string) =>
    byId(id).getBoundingClientRect().bottom <= window.innerHeight + 0.5;

  it.each([205, 286])(
    "高さ %d は、エディタの末尾のカーソルの行と、ターミナルの補助のキーの行が枠の中に見える",
    async (height) => {
      await page.viewport(390, height);
      await renderNode({ session: longSession(), embedded: true, projectId: "intro/node" });
      await connect();
      await show("editor");
      await waitFor(() => expect(document.querySelector(".cm-editor")).not.toBeNull());
      await document.fonts.ready;
      const editor = document.querySelector<HTMLElement>(".cm-editor");
      const view = editor && EditorView.findFromDOM(editor);
      if (!view) throw new Error("エディタが無い");
      act(() => {
        view.focus();
        view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true });
      });
      await waitFor(() => {
        const line = document.querySelector(".cm-activeLine");
        if (!line) throw new Error("カーソルの行が無い");
        const span = visibleSpan(line);
        expect({
          editorInside: endsAboveBottom("editor"),
          cursorLine:
            span.bottom - span.top >= line.getBoundingClientRect().height - 0.5 &&
            span.bottom <= window.innerHeight + 0.5,
        }).toStrictEqual({ editorInside: true, cursorLine: true });
      });

      await show("terminal");
      await screen.findByTestId("playground-code-terminal-keys");
      await waitFor(() => expect(endsAboveBottom("terminal-keys")).toBe(true));
    },
  );

  it("高さ 205 は、DB を使う教材の「SQL」の入力欄の全体が見える", async () => {
    await page.viewport(390, 205);
    await renderNode({
      session: nodeSession({ database: fakeWorkerSqlDatabase() }),
      embedded: true,
      sql: true,
      projectId: "intro/db",
      runtimes: "?runtimes=node,sql",
    });
    await connect();
    await act(async () => {
      articleLink.receive({ type: "show-pane", version: 1, pane: "sql", focus: false });
    });
    await document.fonts.ready;

    await waitFor(() => {
      const input = byId("sql-query");
      const { height } = input.getBoundingClientRect();
      const span = visibleSpan(input);
      expect({ shown: height >= 48, whole: span.bottom - span.top >= height - 0.5 }).toStrictEqual({
        shown: true,
        whole: true,
      });
    });
  });

  it.each([205, 286])("高さ %d は、SQL だけの教材の入力欄が枠の中に収まる", async (height) => {
    await page.viewport(390, height);
    await renderSql({ session: fakeSqlSession(), embedded: true, projectId: "intro/sql" });
    await connect();
    await waitFor(() => expect(endsAboveBottom("sql-query")).toBe(true));
  });
});

describe("記事と接続した、SQL だけの教材の上下の配置", () => {
  /** 全体が枠の中にあり、中央から上下に 21.5px、左右に 19px の点を押すとその要素に当たる。 */
  const pressable = (element: Element) => {
    const rect = element.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const points = [
      // constraint: 隣の操作の押す場所と左右の端が重なるので、左右は中央から 19px で確かめる
      [x - 19, y],
      [x + 19, y],
      [x, y - 21.5],
      [x, y + 21.5],
    ] as const;
    return {
      inside: rect.top >= -0.5 && rect.bottom <= window.innerHeight + 0.5,
      hit: points.every(([left, top]) => element.contains(document.elementFromPoint(left, top))),
    };
  };

  it.each([360, 666])(
    "幅 %d、高さ 700 は、入力欄と結果の両方が見え、「保存」「SQL を実行」と 3 つのタブを押せる",
    async (width) => {
      await page.viewport(width, 700);
      await renderSql({ session: fakeSqlSession(), embedded: true, projectId: "intro/sql" });
      await act(async () => {
        articleLink.receive({ type: "connect", version: 1, controlsPanes: false });
      });
      await document.fonts.ready;

      await waitFor(() => {
        const input = byId("sql-query");
        const results = byId("sql-switch").querySelector('[role="tabpanel"]');
        if (!results) throw new Error("結果の面が無い");
        const inputSpan = visibleSpan(input);
        const resultSpan = visibleSpan(results);
        expect({
          input: inputSpan.bottom - inputSpan.top >= 48,
          results: resultSpan.bottom - resultSpan.top >= 48,
          order: results.getBoundingClientRect().top >= input.getBoundingClientRect().bottom,
        }).toStrictEqual({ input: true, results: true, order: true });
        const ok = { inside: true, hit: true };
        const controls = [
          byId("save"),
          byId("sql-run"),
          ...byId("sql-switch").querySelectorAll('[role="tab"]'),
        ];
        expect(controls.map(pressable)).toStrictEqual([ok, ok, ok, ok, ok]);
      });
    },
  );
});
