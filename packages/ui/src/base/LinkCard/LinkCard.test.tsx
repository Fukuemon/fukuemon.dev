import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";

import * as stories from "./LinkCard.stories";

const { Default, Grid } = composeStories(stories);

const colorOf = (className: string) => {
  render(<span className={className} data-testid={className} />);
  return getComputedStyle(screen.getByTestId(className)).color;
};

const card = () => screen.getByRole("link", { name: /^React（Vite）/ });

describe("LinkCard", () => {
  it("カードの全体が 1 つのリンクで、名前は題、説明、技術の名前の順に読む", () => {
    render(<Default />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(card()).toHaveAccessibleName(
      /^React（Vite）\s*React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。\s*使う技術:\s*React\s*Vite$/,
    );
  });

  it("技術の名前のラベルを 4px の間で並べる", () => {
    render(<Grid />);
    const react = screen.getByText("React");
    const vite = screen.getByText("Vite");
    expect(vite.getBoundingClientRect().left - react.getBoundingClientRect().right).toBe(4);
  });

  it("2 列で説明の高さが違うカードを並べても、ラベルをカードの下端にそろえる", async () => {
    // 2 列になる 48rem 以上の幅で確かめ、ほかのテストのために既定の幅に戻す
    await page.viewport(1024, 896);
    try {
      render(
        <Grid
          description={"React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。".repeat(
            4,
          )}
        />,
      );
      const react = screen.getByText("React");
      const node = screen.getByText("Node.js");
      const [first, second] = screen.getAllByRole("link");
      expect(first!.getBoundingClientRect().top).toBe(second!.getBoundingClientRect().top);
      expect(first!.getBoundingClientRect().bottom - react.getBoundingClientRect().bottom).toBe(
        second!.getBoundingClientRect().bottom - node.getBoundingClientRect().bottom,
      );
    } finally {
      await page.viewport(414, 896);
    }
  });

  it.each([
    ["渡さない", undefined],
    ["空の配列", []],
  ])("技術を%sときはラベルの並びを出さず、名前は題と説明だけを読む", (_, technologies) => {
    render(<Default technologies={technologies} />);
    expect(card()).toHaveAccessibleName(
      /^React（Vite）\s*React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。$/,
    );
  });

  it("カードは 44×44 px 以上を押せる", () => {
    render(<Default />);
    const box = card().getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  it("枠は border-field の 1px で、題は link の色", () => {
    render(<Default />);
    const style = getComputedStyle(card());
    expect(style.borderTopWidth).toBe("1px");
    const border = colorOf("text-border-field");
    expect(style.borderTopColor).toBe(border);
    expect(getComputedStyle(screen.getByText("React（Vite）")).color).toBe(colorOf("text-link"));
  });

  it("hover すると面を surface-subtle にし、題の文字の幅で 2px の罫を引く", async () => {
    render(<span className="bg-surface-subtle" data-testid="subtle" />);
    const subtle = getComputedStyle(screen.getByTestId("subtle")).backgroundColor;
    render(<Default />);
    const link = card();
    const title = screen.getByText("React（Vite）");
    expect(getComputedStyle(title).backgroundSize).toBe("0% 2px");
    expect(title.getBoundingClientRect().width).toBeLessThan(link.getBoundingClientRect().width);
    await userEvent.hover(link);
    await expect.poll(() => getComputedStyle(title).backgroundSize).toBe("100% 2px");
    await expect.poll(() => getComputedStyle(link).backgroundColor).toBe(subtle);
  });

  it("フォーカスの輪を引く", async () => {
    render(<Default />);
    await userEvent.tab();
    expect(card()).toHaveFocus();
    const style = getComputedStyle(card());
    expect(style.outlineStyle).toBe("solid");
    expect(style.outlineWidth).toBe("2px");
  });
});
