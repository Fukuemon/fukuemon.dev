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

const show = (response: SqlResponse, paneHeight = PANE_HEIGHT) =>
  render(
    <ToastProvider>
      <div style={{ blockSize: paneHeight, inlineSize: 600 }}>
        <SqlConsole
          dense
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
