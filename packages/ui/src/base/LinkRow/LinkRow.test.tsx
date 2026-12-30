import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";
import { tokenColor } from "../../test/token-color";

import * as stories from "./LinkRow.stories";
import { present } from "../../test/present";

const { Default, Grid } = composeStories(stories);

const row = () => screen.getByRole("link", { name: /^React（Vite）/ });

describe("LinkRow", () => {
  it("行の全体が 1 つのリンクで、名前は名前、説明、技術の名前の順に読む", () => {
    render(<Default />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(row()).toHaveAccessibleName(
      /^React（Vite）\s*React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。\s*使う技術:\s*React\s*Vite$/,
    );
  });

  it("技術の名前を名前の右に 8px の間で並べ、説明をその下に置く", () => {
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

  it("2 列の並びで説明の高さが違う行を並べても、行の高さをそろえる", async () => {
    // constraint: 2 列になる 56.25rem 以上の幅で確かめ、ほかのテストのために既定の幅に戻す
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
  ])("技術を%sときは技術の名前の並びを出さず、名前は名前と説明だけを読む", (_, technologies) => {
    render(<Default technologies={technologies} />);
    expect(row()).toHaveAccessibleName(
      /^React（Vite）\s*React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。$/,
    );
  });

  it("行は 44×44 px 以上を押せる", () => {
    render(<Default />);
    const box = row().getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  it("下の罫を border の 1px で引き、名前は link の色にする", () => {
    render(<Default />);
    const style = getComputedStyle(row());
    expect(style.borderBottomWidth).toBe("1px");
    expect(style.borderBottomColor).toBe(tokenColor("border"));
    expect(getComputedStyle(screen.getByText("React（Vite）")).color).toBe(tokenColor("link"));
  });

  it("面、影、角丸、上と左右の枠を付けない", () => {
    render(<Default />);
    const style = getComputedStyle(row());
    const probe = document.body.appendChild(document.createElement("div"));
    const unpainted = getComputedStyle(probe).backgroundColor;
    probe.remove();
    expect({
      background: style.backgroundColor,
      shadow: style.boxShadow,
      radius: style.borderTopLeftRadius,
      top: style.borderTopWidth,
      left: style.borderLeftWidth,
      right: style.borderRightWidth,
    }).toStrictEqual({
      background: unpainted,
      shadow: "none",
      radius: "0px",
      top: "0px",
      left: "0px",
      right: "0px",
    });
  });

  it("hover すると名前に 2px の下線を引く", async () => {
    render(<Default />);
    const title = screen.getByText("React（Vite）");
    expect(getComputedStyle(title).textDecorationLine).toBe("none");
    await userEvent.hover(row());
    await expect.poll(() => getComputedStyle(title).textDecorationLine).toBe("underline");
    expect(getComputedStyle(title).textDecorationThickness).toBe("2px");
  });

  it("フォーカスの輪を行の全体の外側に引く", async () => {
    render(<Default />);
    await userEvent.tab();
    expect(row()).toHaveFocus();
    const style = getComputedStyle(row());
    expect(style.outlineStyle).toBe("solid");
    expect(style.outlineWidth).toBe("2px");
    expect(style.outlineOffset).toBe("2px");
  });
});
