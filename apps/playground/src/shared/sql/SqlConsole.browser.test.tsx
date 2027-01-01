import "../../playground.css";

import { ToastProvider } from "@fukuemon/ui";
import type { DatabaseStatus, SqlResponse, Store } from "@fukuemon/sql-runtime";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { NOT_TYPING, typingStore } from "../layout/typing";
import { SqlConsole } from "./SqlConsole";

afterEach(() => {
  cleanup();
  typingStore.set(NOT_TYPING);
});

const READY: DatabaseStatus = { kind: "ready" };
const status: Store<DatabaseStatus> = {
  subscribe: () => () => undefined,
  getSnapshot: () => READY,
};

// constraint: 高さ 700px の画面で Node の教材の SQL のペインが持つ高さにする
const PANE_HEIGHT = 221;

// constraint: 入力欄の下限 48px、段の上の余白 8px、実行の行 2rem が収まらない高さにして、実行の行を隠させる
const HIDDEN_ROW_PANE_HEIGHT = 80;

const found = <T,>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error("要素が無い");
  return value;
};

const show = (response: SqlResponse, paneHeight = PANE_HEIGHT, fit?: { inlineSize: number }) =>
  render(
    <ToastProvider>
      <div style={{ blockSize: paneHeight, inlineSize: fit?.inlineSize ?? 600 }}>
        <SqlConsole
          dense
          fitLowPane={fit !== undefined}
          onChange={() => undefined}
          onRun={async () => response}
          running={false}
          shown={{ value: { id: 1, response } }}
          status={status}
          value="select 1/0;"
        />
      </div>
    </ToastProvider>,
  );

const editorHeight = () =>
  found(
    screen.getByTestId("playground-code-sql-result").parentElement?.previousElementSibling,
  ).getBoundingClientRect().height;

const firstLine = (element: Element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  return found(range.getClientRects()[0]);
};

describe("高さの低い SQL のペイン", () => {
  it("失敗のときは、印、題、本文の 1 行目が結果の欄の中に見える", () => {
    show({ error: { message: "division by zero", code: "22012" }, ms: 1 });

    const field = screen.getByTestId("playground-code-sql-result").getBoundingClientRect();
    const alert = found(
      screen.getByTestId("playground-code-sql-result").querySelector('[role="alert"]'),
    );
    const bottoms = [
      found(alert.querySelector("svg")).getBoundingClientRect().bottom,
      screen.getByText("SQL を実行できませんでした").getBoundingClientRect().bottom,
      firstLine(screen.getByText("division by zero")).bottom,
    ];

    expect(bottoms.filter((bottom) => bottom > field.bottom + 0.5)).toStrictEqual([]);
    expect(editorHeight()).toBeLessThan(127);
  });

  it("成功のときは、段の高さを変えず、入力欄を縮めない", () => {
    show({ results: [], ms: 1 });

    expect(editorHeight()).toBe(127);
  });

  it("失敗でも、実行の行を隠している間は、段の下限を足さない", async () => {
    typingStore.set({ typing: true, hideFileTabs: false });
    show({ error: { message: "division by zero", code: "22012" }, ms: 1 }, HIDDEN_ROW_PANE_HEIGHT);

    const body = found(screen.getByTestId("playground-code-sql-result").parentElement);

    await waitFor(() => expect(body.className).toContain("runRowHidden"));
    expect(getComputedStyle(body).minBlockSize).toBe("0px");
  });
});

const ROWS: SqlResponse = {
  results: [
    {
      fields: ["n"],
      fieldTypes: [23],
      rows: Array.from({ length: 20 }, (_, index) => [index + 1]),
      affectedRows: 0,
      totalRows: 20,
      truncated: false,
    },
  ],
  ms: 1,
};

// constraint: 幅 1280px で高さ 600px、700px、800px の画面の、Node の教材の SQL のペインの高さ
const PANE_AT_600 = 175;
const PANE_AT_700 = 217;
const PANE_AT_800 = 259;

const layoutOfRows = () => {
  const result = screen.getByTestId("playground-code-sql-result");
  const field = result.getBoundingClientRect();
  const editor = screen.getByTestId("playground-code-sql-query").getBoundingClientRect();
  const secondRow = found(result.querySelectorAll("tbody tr")[1]).getBoundingClientRect();
  return {
    beside: field.left >= editor.right,
    rowsInField: secondRow.bottom <= field.bottom + 0.5,
    editorHeight: editor.height,
  };
};

describe("低いペインに合わせる SQL のペイン", () => {
  it.each([PANE_AT_600, PANE_AT_700])(
    "高さ %ipx では、結果の欄を入力欄の右に置き、2 行が見える",
    (height) => {
      show(ROWS, height, { inlineSize: 900 });

      expect(layoutOfRows()).toMatchObject({ beside: true, rowsInField: true });
    },
  );

  it("縦の並びで入る高さでは、入力欄を縮めて 2 行が見える", () => {
    show(ROWS, PANE_AT_800, { inlineSize: 900 });

    const layout = layoutOfRows();

    expect(layout).toMatchObject({ beside: false, rowsInField: true });
    expect(layout.editorHeight).toBeLessThan(127);
  });

  it("高いペインでは、入力欄を縮めない", () => {
    show(ROWS, 400, { inlineSize: 900 });

    expect(layoutOfRows()).toMatchObject({ beside: false, editorHeight: 127 });
  });

  it("幅が狭いペインでは、低くても縦の並びのままにする", () => {
    show(ROWS, PANE_AT_600, { inlineSize: 500 });

    expect(layoutOfRows().beside).toBe(false);
  });
});
