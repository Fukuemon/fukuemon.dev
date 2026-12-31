import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { SplitPane } from "./SplitPane";
import * as stories from "./SplitPane.stories";
import { present } from "../../test/present";

const { Horizontal, Pixels, Scroll, SecondaryCollapsed, Vertical } = composeStories(stories);

const widths = () => ({
  primary: present(screen.getByText("エディタ").parentElement).getBoundingClientRect().width,
  secondary: present(screen.getByText("プレビュー").parentElement).getBoundingClientRect().width,
});

describe("SplitPane", () => {
  it("下の領域を畳むと、仕切りを隠して下の領域を中身の高さにし、開くと元の大きさに戻る", () => {
    const view = render(<Vertical />);
    const area = (text: string) => present(screen.getByText(text).parentElement);
    const before = area("端末").getBoundingClientRect().height;
    view.rerender(<Vertical isSecondaryCollapsed />);
    expect(screen.queryByRole("separator")).toBeNull();
    const content = screen.getByText("端末");
    expect(area("端末").getBoundingClientRect().height).toBeLessThan(before);
    expect(area("端末").scrollHeight).toBe(area("端末").clientHeight);
    expect(area("エディタ").getBoundingClientRect().bottom).toBeCloseTo(
      area("端末").getBoundingClientRect().top,
      0,
    );
    view.rerender(<Vertical />);
    expect(screen.getByText("端末")).toBe(content);
    expect(area("端末").getBoundingClientRect().height).toBeCloseTo(before, 0);
  });

  it("下の領域を畳んで中身を出せる story は、仕切りを出さない", () => {
    render(<SecondaryCollapsed />);
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("左右の矢印のキーで仕切りが動き、両側の領域の幅が変わる", async () => {
    render(<Horizontal />);
    const separator = screen.getByRole("separator", { name: "エディタとプレビューの境界" });
    expect(separator).toHaveAttribute("aria-orientation", "vertical");
    await userEvent.tab();
    expect(separator).toHaveFocus();
    const before = widths();
    await userEvent.keyboard("{ArrowRight}");
    expect(separator).toHaveAttribute("aria-valuenow", "55");
    const after = widths();
    expect(after.primary).toBeGreaterThan(before.primary);
    expect(after.secondary).toBeLessThan(before.secondary);
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(separator).toHaveAttribute("aria-valuenow", "45");
    expect(widths().primary).toBeLessThan(before.primary);
  });

  it("Home と End で最小と最大へ動き、その外へは動かない", async () => {
    render(<Horizontal />);
    const separator = screen.getByRole("separator");
    await userEvent.tab();
    await userEvent.keyboard("{End}{ArrowRight}");
    expect(separator).toHaveAttribute("aria-valuenow", "80");
    await userEvent.keyboard("{Home}{ArrowLeft}");
    expect(separator).toHaveAttribute("aria-valuenow", "20");
  });

  it("上下に並べたときは、上下の矢印のキーで動き、左右の矢印のキーでは動かない", async () => {
    render(<Vertical />);
    const separator = screen.getByRole("separator", { name: "エディタと端末の境界" });
    expect(separator).toHaveAttribute("aria-orientation", "horizontal");
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");
    expect(separator).toHaveAttribute("aria-valuenow", "70");
    await userEvent.keyboard("{ArrowUp}");
    expect(separator).toHaveAttribute("aria-valuenow", "65");
  });

  it("px で決めたときは、左の領域を初期の幅にし、16px ずつ 160px から 480px の間で動く", async () => {
    render(<Pixels />);
    const separator = screen.getByRole("separator", { name: "ファイルのツリーの幅" });
    const primary = () =>
      present(screen.getByText("ファイル").parentElement).getBoundingClientRect().width;
    expect(separator).toHaveAttribute("aria-valuenow", "220");
    expect(primary()).toBe(220);
    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");
    expect(separator).toHaveAttribute("aria-valuenow", "236");
    expect(primary()).toBe(236);
    await userEvent.keyboard("{End}{ArrowRight}");
    expect(separator).toHaveAttribute("aria-valuemax", "480");
    expect(separator).toHaveAttribute("aria-valuenow", "480");
    await userEvent.keyboard("{Home}{ArrowLeft}");
    expect(separator).toHaveAttribute("aria-valuemin", "160");
    expect(separator).toHaveAttribute("aria-valuenow", "160");
  });

  it("仕切りは場所を取らず、両側の領域の境に 1px の罫を引く", () => {
    render(<Horizontal />);
    const separator = screen.getByRole("separator");
    const { primary, secondary } = widths();
    expect(primary + secondary).toBe(
      present(separator.parentElement).getBoundingClientRect().width,
    );
    expect(present(separator.firstElementChild).getBoundingClientRect().width).toBe(1);
  });

  it("マウスで押す端末では、仕切りは 8 px の幅で押せ、マウスで引くと動く", async () => {
    render(<Horizontal />);
    const separator = screen.getByRole("separator");
    expect(separator.getBoundingClientRect().width).toBe(8);
    await userEvent.dragAndDrop(separator, screen.getByText("エディタ"));
    expect(Number(separator.getAttribute("aria-valuenow"))).toBeLessThan(50);
  });

  it("仕切りは両側の領域の余白に 4 px ずつ重なり、重なりの外の端の点は領域が受ける", () => {
    render(<Scroll />);
    const separator = screen.getByRole("separator").getBoundingClientRect();
    const primary = present(screen.getByRole("list", { name: "エディタ" }).parentElement);
    const secondary = present(screen.getByRole("list", { name: "プレビュー" }).parentElement);
    const p = primary.getBoundingClientRect();
    const s = secondary.getBoundingClientRect();
    expect(separator.left).toBe(p.right - 4);
    expect(separator.right).toBe(s.left + 4);
    const y = p.top + p.height / 2;
    expect(primary.contains(document.elementFromPoint(p.right - 6, y))).toBe(true);
    expect(secondary.contains(document.elementFromPoint(s.left + 6, y))).toBe(true);
  });
});

describe("SplitPane の隠す左の領域", () => {
  it("領域と仕切りを隠しても、右の領域の要素を作り直さない", () => {
    const view = (hidden: boolean) => (
      <SplitPane
        isPrimaryHidden={hidden}
        label="境界"
        primary={<p>一覧</p>}
        primaryId="files"
        secondary={<p>エディタ</p>}
      />
    );
    const { rerender } = render(view(false));
    const secondary = screen.getByText("エディタ");
    rerender(view(true));
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.getByText("一覧")).not.toBeVisible();
    expect(screen.getByText("エディタ")).toBe(secondary);
    expect(present(screen.getByText("一覧").parentElement).id).toBe("files");
  });
});
