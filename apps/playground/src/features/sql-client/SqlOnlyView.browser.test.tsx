import "../../playground.css";

import { ToastProvider } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { articleLink } from "../../infrastructure/article-link/article-connection";
import { createStore } from "../../shared/store/store";
import type { ShownResult } from "../../shared/sql/useSqlRun";
import { fakeSqlSession } from "./fake-session.adapter";
import { SqlOnlyView } from "./SqlOnlyView.container";

afterEach(cleanup);

const INT4_OID = 23;
const COLUMNS = 12;

const manyRows = createStore<ShownResult | undefined>({
  id: 1,
  response: {
    ms: 3,
    inTransaction: false,
    results: [
      {
        fields: Array.from({ length: COLUMNS }, (_, column) => `column_${column}`),
        fieldTypes: Array.from({ length: COLUMNS }, () => INT4_OID),
        rows: Array.from({ length: 100 }, (_, row) =>
          Array.from({ length: COLUMNS }, (_, column) => `value-${row}-${column}`),
        ),
        affectedRows: 0,
        truncated: false,
        totalRows: 100,
      },
    ],
  },
});

const open = async (width: number, height: number) => {
  await page.viewport(width, height);
  // constraint: ペインは実行環境の Promise を待って中断するので、await しない act では passive effect が流れない
  await act(async () =>
    render(
      <ToastProvider>
        <main style={{ display: "flex", flexDirection: "column", blockSize: "100dvh" }}>
          <SqlOnlyView
            embedded={false}
            nodeDatabase={false}
            projectName="SQL"
            session={fakeSqlSession({ shown: manyRows })}
          />
        </main>
      </ToastProvider>,
    ),
  );
};

const rect = (element: Element) => element.getBoundingClientRect();
const found = <T,>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error("要素が無い");
  return value;
};
const separator = () => screen.getByRole("separator", { name: "エディタと結果の高さ" });
const editorArea = () => found(separator().previousElementSibling);
const resultArea = () => found(separator().nextElementSibling);
const heights = () => ({
  editor: rect(editorArea()).height,
  result: rect(resultArea()).height,
});
const resultScroller = () => screen.getByTestId("playground-code-sql-result");

const truncatedRows = createStore<ShownResult | undefined>({
  id: 1,
  response: {
    ms: 12345.6,
    inTransaction: false,
    results: [
      {
        fields: ["id"],
        fieldTypes: [INT4_OID],
        rows: Array.from({ length: 1000 }, (_, row) => [`${row}`]),
        affectedRows: 0,
        truncated: true,
        totalRows: 123456,
      },
    ],
  },
});

describe("SqlOnlyView の記事の枠の配置が替わるときのフォーカス", () => {
  it("タブの帯の「結果」にフォーカスがあるまま高さが 500px 以上に替わると、選んでいるタブへ移す", async () => {
    await page.viewport(800, 400);
    await act(async () =>
      render(
        <ToastProvider>
          <main style={{ display: "flex", flexDirection: "column", blockSize: "100dvh" }}>
            <SqlOnlyView
              embedded
              nodeDatabase={false}
              projectId="intro/db"
              projectName="SQL"
              session={fakeSqlSession({ shown: manyRows })}
            />
          </main>
        </ToastProvider>,
      ),
    );
    await act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes: false });
    });
    const resultTab = (testId: string) =>
      within(screen.getByTestId(testId)).getByRole("tab", { name: "結果" });
    await act(async () => userEvent.click(resultTab("playground-code-sql-tabs")));
    expect(document.activeElement).toBe(resultTab("playground-code-sql-tabs"));

    // constraint: act の中では子と親の描き直しが 1 回にまとまるので、act で包まずに画面の大きさを替える
    await page.viewport(800, 700);

    await vi.waitFor(() =>
      expect(document.activeElement).toBe(resultTab("playground-code-sql-switch")),
    );
  });
});

describe("SqlOnlyView の件数と時間の帯の高さ", () => {
  it("幅 320px で文が 2 行に折り返しても、「テーブル」に替えて帯の高さが変わらず、文は隠れる", async () => {
    await page.viewport(320, 700);
    await act(async () =>
      render(
        <ToastProvider>
          <main style={{ display: "flex", flexDirection: "column", blockSize: "100dvh" }}>
            <SqlOnlyView
              embedded
              nodeDatabase={false}
              projectId="intro/db"
              projectName="SQL"
              session={fakeSqlSession({ shown: truncatedRows })}
            />
          </main>
        </ToastProvider>,
      ),
    );
    await act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes: true });
    });
    await act(async () => {
      articleLink.receive({ type: "show-pane", version: 1, pane: "preview", focus: false });
    });
    const header = () => found(document.querySelector("[data-sql-result-header]"));
    const before = rect(header()).height;
    expect(before).toBeGreaterThan(40);

    const tables = within(screen.getByTestId("playground-code-sql-switch")).getByRole("tab", {
      name: "テーブル",
    });
    await act(async () => fireEvent.click(tables));

    expect(rect(header()).height).toBe(before);
    for (const summary of header().querySelectorAll("p")) {
      expect(getComputedStyle(summary).visibility).toBe("hidden");
    }
    expect(header().querySelectorAll("p")).toHaveLength(2);
  });
});

describe("SqlOnlyView の広い配置の実寸", () => {
  it.each([
    [1280, 800],
    [768, 900],
  ])("%d×%d で、エディタの下に結果を置き、ページは送らず結果の中だけを送る", async (w, h) => {
    await open(w, h);
    const root = found(document.scrollingElement);
    const tables = found(screen.getByTestId("playground-code-tables").closest("aside"));
    const { editor, result } = heights();

    expect(rect(resultScroller()).top).toBeGreaterThanOrEqual(rect(editorArea()).bottom);
    expect(Math.round(rect(tables).width)).toBe(240);
    expect(editor / (editor + result)).toBeCloseTo(0.45, 1);
    // constraint: ToastProvider が main の後に置く 1px の LiveRegion（絶対配置）の分だけ、ページが長くなる
    expect(root.scrollHeight - root.clientHeight).toBeLessThanOrEqual(1);
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    const vertical = resultScroller();
    const horizontal = found(vertical.querySelector("table")?.parentElement);
    expect(vertical.clientHeight).toBeGreaterThan(0);
    expect(["auto", "scroll"]).toContain(getComputedStyle(vertical).overflowY);
    expect(["auto", "scroll"]).toContain(getComputedStyle(horizontal).overflowX);
    vertical.scrollTop = 100;
    horizontal.scrollLeft = 100;
    expect(vertical.scrollTop).toBeGreaterThan(0);
    expect(horizontal.scrollLeft).toBeGreaterThan(0);
    expect(screen.queryByRole("tab", { name: "ログ" })).toBeNull();
    expect(document.querySelector(".xterm")).toBeNull();
  });

  it("矢印のキーで境界を動かすと、エディタと結果の高さが変わる", async () => {
    await open(1280, 800);
    const before = heights();
    act(() => separator().focus());
    fireEvent.keyDown(separator(), { key: "ArrowDown" });
    const down = heights();
    expect(down.editor).toBeGreaterThan(before.editor);
    expect(down.result).toBeLessThan(before.result);
    fireEvent.keyDown(separator(), { key: "ArrowUp" });
    fireEvent.keyDown(separator(), { key: "ArrowUp" });
    expect(heights().editor).toBeLessThan(before.editor);
    expect(heights().result).toBeGreaterThan(before.result);
  });

  it("境界をドラッグすると、エディタと結果の高さが変わる", async () => {
    await open(1280, 800);
    const before = heights();
    const handle = separator();
    // constraint: 合成した PointerEvent は有効なポインタを持たず、setPointerCapture が投げる
    handle.setPointerCapture = () => undefined;
    const { left, top } = rect(handle);
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: left + 10, clientY: top });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: left + 10, clientY: top + 120 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(heights().editor).toBeGreaterThan(before.editor + 80);
    expect(heights().result).toBeLessThan(before.result - 80);
  });
});
