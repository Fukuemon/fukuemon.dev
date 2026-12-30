import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { EditorKeyBar } from "./EditorKeyBar";

afterEach(cleanup);

const LABELS = [
  "Tab",
  "(",
  ")",
  "{",
  "}",
  '"',
  "'",
  ";",
  "=",
  "<",
  ">",
  "/",
  "_",
  "←",
  "→",
  "↑",
  "↓",
  "取り消す",
];

it("決めた順にキーを並べ、右端に渡した操作と「キーボードを閉じる」を置くこと", () => {
  render(
    <EditorKeyBar
      actions={<button type="button">保存</button>}
      onDismiss={() => {}}
      onKey={() => {}}
    />,
  );
  const names = screen.getAllByRole("button").map((button) => button.textContent);
  expect(names).toEqual([...LABELS, "保存", ""]);
  expect(screen.getByRole("button", { name: "キーボードを閉じる" })).toBeDefined();
});

it("押したキーと「キーボードを閉じる」を知らせること", () => {
  const onKey = vi.fn();
  const onDismiss = vi.fn();
  render(<EditorKeyBar onDismiss={onDismiss} onKey={onKey} />);
  fireEvent.click(screen.getByRole("button", { name: "左の矢印" }));
  fireEvent.click(screen.getByRole("button", { name: "取り消す" }));
  fireEvent.click(screen.getByRole("button", { name: "キーボードを閉じる" }));
  expect(onKey.mock.calls).toEqual([["ArrowLeft"], ["Undo"]]);
  expect(onDismiss).toHaveBeenCalledOnce();
});

it("行のどの操作を押し始めても、フォーカスを移さないこと", () => {
  render(
    <EditorKeyBar
      actions={<button type="button">保存</button>}
      onDismiss={() => {}}
      onKey={() => {}}
    />,
  );
  for (const button of screen.getAllByRole("button")) {
    expect(fireEvent.mouseDown(button)).toBe(false);
    expect(fireEvent.pointerDown(button)).toBe(false);
  }
});
