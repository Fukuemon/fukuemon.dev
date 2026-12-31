import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { PreviewFrame } from "./PreviewFrame";
import * as stories from "./PreviewFrame.stories";

const { Default, Empty, Error, Pending } = composeStories(stories);

/** 再読み込みを押すと、ボタンが消えて欄が使えなくなる枠。 */
function Locking() {
  const [locked, setLocked] = useState(false);
  return (
    <PreviewFrame
      onNavigate={locked ? undefined : () => undefined}
      onReload={locked ? undefined : () => setLocked(true)}
      url={locked ? "" : "localhost:3000/"}
    >
      <iframe title="画面" />
    </PreviewFrame>
  );
}

describe("PreviewFrame", () => {
  it("キーボードで押してボタンが消えると、フォーカスを使えない間の URL の欄に移す", async () => {
    render(<Locking />);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "再読み込み" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const field = screen.getByRole("textbox", { name: "プレビューの URL" });
    expect(field).toHaveAttribute("readonly");
    expect(field).toHaveFocus();
  });

  it("マウスで押してボタンが消えても、URL の欄にフォーカスを移さない", async () => {
    render(<Locking />);
    await userEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(screen.getByRole("textbox", { name: "プレビューの URL" })).not.toHaveFocus();
  });

  beforeEach(() => {
    for (const spy of [Default.args.onNavigate, Default.args.onReload]) {
      vi.mocked(spy)?.mockClear();
    }
  });

  it("testIds を、再読み込み、URL の欄、iframe を置く領域に付ける", () => {
    render(<Default testIds={{ reload: "reload", url: "url", frame: "frame" }} />);
    expect(screen.getByTestId("reload")).toBe(screen.getByRole("button", { name: "再読み込み" }));
    expect(screen.getByTestId("url")).toBe(
      screen.getByRole("textbox", { name: "プレビューの URL" }),
    );
    expect(screen.getByTestId("frame")).toContainElement(screen.getByTitle("プレビューの画面"));
  });

  it("URL を欄に出し、iframe を置く", () => {
    render(<Default />);
    expect(screen.getByRole("textbox", { name: "プレビューの URL" })).toHaveValue(
      "localhost:3000/",
    );
    expect(screen.getByTitle("プレビューの画面")).toBeInTheDocument();
  });

  it("帯には、再読み込み、URL の欄の順に並べる", () => {
    render(<Default />);
    const reload = screen.getByRole("button", { name: "再読み込み" }).getBoundingClientRect();
    const field = screen.getByRole("textbox", { name: "プレビューの URL" }).getBoundingClientRect();
    expect(reload.right).toBeLessThanOrEqual(field.left);
  });

  it("Enter キーで欄の文字を onNavigate に渡し、欄に url を出し直す", async () => {
    render(<Default />);
    const field = screen.getByRole("textbox", { name: "プレビューの URL" });
    await userEvent.clear(field);
    await userEvent.type(field, "localhost:3001/a");
    expect(Default.args.onNavigate).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(Default.args.onNavigate).toHaveBeenCalledExactlyOnceWith("localhost:3001/a");
    expect(field).toHaveValue("localhost:3000/");
  });

  it("Escape キーで、打ちかけの文字を捨てて url を出し直し、onNavigate を呼ばない", async () => {
    render(<Default />);
    const field = screen.getByRole("textbox", { name: "プレビューの URL" });
    await userEvent.type(field, "a");
    await userEvent.keyboard("{Escape}");
    expect(field).toHaveValue("localhost:3000/");
    expect(Default.args.onNavigate).not.toHaveBeenCalled();
  });

  it("打ちかけのまま「再読み込み」を押すと、欄に url を出し直し、onReload だけを呼ぶ", async () => {
    render(<Default />);
    const field = screen.getByRole("textbox", { name: "プレビューの URL" });
    await userEvent.type(field, "b");
    await userEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(field).toHaveValue("localhost:3000/");
    expect(Default.args.onReload).toHaveBeenCalledOnce();
    expect(Default.args.onNavigate).not.toHaveBeenCalled();
  });

  it("ウィンドウを切り替えて欄にフォーカスが残るときは、打ちかけの文字を残す", async () => {
    render(<Default />);
    const field = screen.getByRole("textbox", { name: "プレビューの URL" });
    await userEvent.type(field, "c");
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(field).toHaveFocus();
    expect(field).toHaveValue("localhost:3000/c");
  });

  it.each([
    ["Enter", "isComposing", { isComposing: true }],
    ["Enter", "keyCode 229", { keyCode: 229 }],
    ["Escape", "isComposing", { isComposing: true }],
  ])(
    "IME の変換中の %s（%s）では、onNavigate を呼ばず、打ちかけの文字を残す",
    async (key, _, init) => {
      render(<Default />);
      const field = screen.getByRole("textbox", { name: "プレビューの URL" });
      await userEvent.type(field, "a");
      field.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }));
      expect(Default.args.onNavigate).not.toHaveBeenCalled();
      expect(field).toHaveValue("localhost:3000/a");
    },
  );

  it("URL の欄は、自動の大文字、自動修正、スペルの検査を止める", () => {
    render(<Default />);
    const field = screen.getByRole("textbox", { name: "プレビューの URL" });
    expect(field).toHaveAttribute("autocapitalize", "off");
    expect(field).toHaveAttribute("autocorrect", "off");
    expect(field).toHaveAttribute("spellcheck", "false");
  });

  it("onNavigate を渡さないときは、欄を書き換えられない", () => {
    render(<Empty />);
    expect(screen.getByRole("textbox", { name: "プレビューの URL" })).toHaveAttribute("readonly");
  });

  it("URL の欄と再読み込みのボタンは、上下の中央がそろう", () => {
    render(<Default />);
    const field = screen.getByRole("textbox", { name: "プレビューの URL" }).getBoundingClientRect();
    const button = screen.getByRole("button", { name: "再読み込み" }).getBoundingClientRect();
    expect(field.top + field.height / 2).toBe(button.top + button.height / 2);
  });

  it("ダミーの中身の色は、開いている画面のテーマの地の色と文字の色にそろう", () => {
    const srcDocOf = () => screen.getByTitle("プレビューの画面").getAttribute("srcdoc") ?? "";
    const { unmount } = render(<Default />);
    const light = srcDocOf();
    expect(light).toContain(getComputedStyle(document.body).backgroundColor);
    unmount();
    document.documentElement.setAttribute("data-theme", "dark");
    try {
      render(<Default />);
      expect(srcDocOf()).toContain(getComputedStyle(document.body).backgroundColor);
      expect(srcDocOf()).not.toBe(light);
    } finally {
      document.documentElement.removeAttribute("data-theme");
    }
  });

  it("URL の欄は 28 px の高さと 13 px の文字、再読み込みのボタンは 28 px 四方で押せ、押すと onReload を呼ぶ（apps/playground/adr/dense-text-and-targets.md）", async () => {
    render(<Default />);
    const button = screen.getByRole("button", { name: "再読み込み" });
    const rect = button.getBoundingClientRect();
    expect(rect.width).toBe(28);
    expect(rect.height).toBe(28);
    const field = screen.getByRole("textbox", { name: "プレビューの URL" });
    expect(field.getBoundingClientRect().height).toBe(28);
    expect(getComputedStyle(field).fontSize).toBe("13px");
    await userEvent.click(button);
    expect(Default.args.onReload).toHaveBeenCalledOnce();
  });

  it("onReload を渡さないときはボタンを出さず、エラーでは iframe を描かない", () => {
    const { unmount } = render(<Empty />);
    expect(screen.queryByRole("button")).toBeNull();
    unmount();
    render(<Error />);
    expect(screen.getByRole("alert")).toHaveTextContent("プレビューを開けませんでした");
    expect(screen.queryByTitle("プレビューの画面")).toBeNull();
  });

  it("起動を待つ pending のときは、URL の欄も、再読み込みのボタンも、iframe も、待ちの文も出さない", () => {
    render(<Pending />);
    expect({
      region: screen.getByRole("region", { name: "プレビュー" }) !== null,
      url: screen.queryByRole("textbox"),
      button: screen.queryByRole("button"),
      iframe: screen.queryByTitle("プレビューの画面"),
      status: screen.queryByRole("status"),
    }).toStrictEqual({ region: true, url: null, button: null, iframe: null, status: null });
  });

  it("marks を渡すと再読み込み・URL 欄・フレームに目印を付け、渡さないと付けない", () => {
    const { container, rerender } = render(
      <Default
        marks={{
          reload: { "data-element": "「再読み込み」ボタン", "data-kind": "操作" },
          url: { "data-element": "URL の入力欄", "data-kind": "入力" },
          frame: { "data-element": "プレビュー" },
        }}
        testIds={{ reload: "reload", url: "url", frame: "frame" }}
      />,
    );
    expect(screen.getByTestId("reload")).toHaveAttribute("data-element", "「再読み込み」ボタン");
    expect(screen.getByTestId("reload")).toHaveAttribute("data-kind", "操作");
    expect(screen.getByTestId("url")).toHaveAttribute("data-element", "URL の入力欄");
    expect(screen.getByTestId("url")).toHaveAttribute("data-kind", "入力");
    expect(screen.getByTestId("frame")).toHaveAttribute("data-element", "プレビュー");

    rerender(<Default />);
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
