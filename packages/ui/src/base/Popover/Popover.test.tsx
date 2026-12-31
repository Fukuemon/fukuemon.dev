import { composeStories } from "@storybook/react-vite";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import * as stories from "./Popover.stories";

const { Closed, External } = composeStories(stories);

const text = "ボタンの下に開く面の内容です。";

const openPopover = async () => {
  await userEvent.click(screen.getByRole("button", { name: "名前" }));
  return screen.getByText(text);
};

describe("Popover", () => {
  it("ボタンを押すたびに開閉し、aria-expanded と aria-controls で伝える", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "名前" });
    const panel = await openPopover();
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-controls", panel.id);
    await userEvent.click(button);
    expect(screen.queryByText(text)).toBeNull();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("面を押すとフォーカスが面へ移り、閉じない", async () => {
    render(<Closed />);
    const panel = await openPopover();
    await userEvent.click(panel);
    expect(panel).toHaveFocus();
    expect(panel).toBeInTheDocument();
  });

  it("面の下の端に、ボタンとの間を空けて開き、出るときの動きを付ける", async () => {
    render(<Closed />);
    const panel = await openPopover();
    const button = screen.getByRole("button", { name: "名前" });
    expect(panel.getBoundingClientRect().top).toBeGreaterThan(
      button.getBoundingClientRect().bottom,
    );
    expect(getComputedStyle(panel).animationName).not.toBe("none");
  });

  it("面の外を押すと閉じる", async () => {
    render(
      <div>
        <p>外</p>
        <Closed />
      </div>,
    );
    await openPopover();
    await userEvent.click(screen.getByText("外"));
    expect(screen.queryByText(text)).toBeNull();
  });

  it("Tab キーでフォーカスが外へ出ると閉じる", async () => {
    render(
      <div>
        <Closed />
        <button type="button">次</button>
      </div>,
    );
    await openPopover();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "次" })).toHaveFocus();
    expect(screen.queryByText(text)).toBeNull();
  });

  it("面の中で Escape キーを押すと閉じ、フォーカスをボタンへ戻す", async () => {
    render(<Closed />);
    await userEvent.click(await openPopover());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText(text)).toBeNull();
    expect(screen.getByRole("button", { name: "名前" })).toHaveFocus();
  });

  it("文字を変換している間の Escape キーでは閉じない", async () => {
    render(<Closed />);
    fireEvent.keyDown(await openPopover(), { key: "Escape", isComposing: true });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each(["pointer", "keyboard"])("開閉を切り替えないボタンを %s で押すと閉じる", async (how) => {
    render(<External />);
    await userEvent.click(screen.getByRole("button", { name: "説明を出す" }));
    const menu = screen.getByRole("button", { name: "メニュー" });
    if (how === "pointer") await userEvent.click(menu);
    else {
      act(() => menu.focus());
      await userEvent.keyboard("{Enter}");
    }
    expect(screen.queryByText(text)).toBeNull();
  });

  it("開閉を切り替えないボタンがあるときも、Escape キーで閉じ、そのボタンへフォーカスを戻す", async () => {
    render(<External />);
    await userEvent.click(screen.getByRole("button", { name: "説明を出す" }));
    await userEvent.click(screen.getByText(text));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText(text)).toBeNull();
    expect(screen.getByRole("button", { name: "メニュー" })).toHaveFocus();
  });
});
