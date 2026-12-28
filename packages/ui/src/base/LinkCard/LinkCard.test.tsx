import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";
import { tokenColor } from "../../test/token-color";

import * as stories from "./LinkCard.stories";
import { present } from "../../test/present";

const { Default, Grid } = composeStories(stories);

const card = () => screen.getByRole("link", { name: /^React（Vite）/ });

describe("LinkCard", () => {
  it("カードの全体が 1 つのリンクで、名前は題、説明、技術の名前の順に読む", () => {
    render(<Default />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(card()).toHaveAccessibleName(
      /^React（Vite）\s*React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。\s*使う技術:\s*React\s*Vite$/,
    );
  });

  it("技術の名前を題の右に 8px の間で並べ、説明をその下に置く", () => {
    render(<Default />);
    const title = screen.getByText("React（Vite）").getBoundingClientRect();
    const react = screen.getByText("React").getBoundingClientRect();
    const vite = screen.getByText("Vite").getBoundingClientRect();
    const description = screen.getByText(/^React のコンポーネント/).getBoundingClientRect();
    expect(react.left).toBeGreaterThanOrEqual(title.right);
    expect(react.top).toBeLessThan(title.bottom);
    expect(vite.left - react.right).toBe(8);
    expect(description.top).toBeGreaterThanOrEqual(Math.max(title.bottom, vite.bottom));
  });

  it("3 列の並びで説明の高さが違うカードを並べても、カードの高さをそろえる", async () => {
    // constraint: 3 列になる 56.25rem 以上の幅で確かめ、ほかのテストのために既定の幅に戻す
    await page.viewport(1024, 896);
    try {
      render(
        <Grid
          description={"React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。".repeat(
            4,
          )}
        />,
      );
      const [first, second] = screen.getAllByRole("link");
      expect(present(first).getBoundingClientRect().top).toBe(
        present(second).getBoundingClientRect().top,
      );
      expect(present(first).getBoundingClientRect().bottom).toBe(
        present(second).getBoundingClientRect().bottom,
      );
    } finally {
      await page.viewport(414, 896);
    }
  });

  it.each([
    ["渡さない", undefined],
    ["空の配列", []],
  ])("技術を%sときは技術の名前の並びを出さず、名前は題と説明だけを読む", (_, technologies) => {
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

  it("枠は border の 1px で、題は本文の色", () => {
    render(<Default />);
    const style = getComputedStyle(card());
    expect(style.borderTopWidth).toBe("1px");
    const border = tokenColor("border");
    expect(style.borderTopColor).toBe(border);
    expect(getComputedStyle(screen.getByText("React（Vite）")).color).toBe(tokenColor("text"));
  });

  it("角は 14px で、面は surface-card の色にし、薄い影を付ける", () => {
    render(<Default />);
    const style = getComputedStyle(card());
    expect(style.borderTopLeftRadius).toBe("14px");
    expect(style.backgroundColor).toBe(tokenColor("surface-card"));
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.boxShadow = "var(--app-shadow-card)";
    const shadow = getComputedStyle(probe).boxShadow;
    probe.remove();
    expect(shadow).not.toBe("none");
    expect(style.boxShadow).toBe(shadow);
  });

  it("hover すると枠を link の色にする", async () => {
    const link = tokenColor("link");
    render(<Default />);
    await userEvent.hover(card());
    await expect.poll(() => getComputedStyle(card()).borderTopColor).toBe(link);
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
