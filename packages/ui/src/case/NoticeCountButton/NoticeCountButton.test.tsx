import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { fn } from "storybook/test";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { NoticeCountButton } from "./NoticeCountButton";
import * as stories from "./NoticeCountButton.stories";

const { Expanded, Five, Floating, Single } = composeStories(stories);

describe("NoticeCountButton", () => {
  it("0 件のときは何も描画しない", () => {
    const { container } = render(<NoticeCountButton items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("1 件のときは短い名前と種類の読み上げ文字を出し、高さ 24px のカプセル形にする", () => {
    render(<Single />);
    const button = screen.getByRole("button", { name: "失敗: 保存失敗" });
    const style = getComputedStyle(button);
    const rect = button.getBoundingClientRect();
    expect({
      height: Math.round(rect.height),
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      expanded: button.getAttribute("aria-expanded"),
    }).toStrictEqual({
      height: 24,
      fontSize: "12px",
      fontWeight: "700",
      expanded: "false",
    });
  });

  it("失敗 2 件、注意 2 件、お知らせ 1 件のときは「失敗 2 注意 2 お知らせ 1」の順に出す（観点 4）", () => {
    render(<Five />);
    const button = screen.getByRole("button", { name: "失敗 2 注意 2 お知らせ 1" });
    expect(button.textContent).toBe("失敗 2 注意 2 お知らせ 1");
  });

  it("浮かべる指定を付けたときだけ --app-shadow-raised の影が付く", () => {
    const probe = document.createElement("div");
    probe.style.boxShadow = "var(--app-shadow-raised)";
    document.body.append(probe);
    const raised = getComputedStyle(probe).boxShadow;
    probe.remove();

    const first = render(<Single />);
    const placed = getComputedStyle(screen.getByRole("button")).boxShadow;
    first.unmount();
    render(<Floating />);
    const floating = getComputedStyle(screen.getByRole("button")).boxShadow;

    expect(raised).not.toBe("none");
    expect({ placed, floating }).toStrictEqual({ placed: "none", floating: raised });
  });

  it("押すと onClick を呼び、開いている状態では aria-expanded=true になる", async () => {
    const onClick = fn();
    const first = render(<Single onClick={onClick} />);
    await userEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledOnce();
    first.unmount();

    render(<Expanded />);
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
  });
});
