import "../../playground.css";

import { ToastProvider } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { createStore } from "../../shared/store/store";
import type { ShownResult } from "../../shared/sql-console/useSqlRun";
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
