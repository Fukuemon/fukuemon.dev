import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { Notice } from "./Notice";
import * as stories from "./Notice.stories";
import { htmlElement, present, svgElement } from "../../test/present";
import { tokenColor } from "../../test/token-color";

const { Compact, Danger, Info, Success, Warning } = composeStories(stories);

describe("Notice", () => {
  it("静的に描いた HTML に、題と本文の文字がある", () => {
    const html = renderToStaticMarkup(<Warning />);
    expect(html).toContain("注意");
    expect(html).toContain("本番のデータベースでは流さない。");
  });

  it("記事の注意書きは role を持たず、isAlert の知らせだけを alert として読み上げる", () => {
    const { unmount } = render(<Warning />);
    expect(screen.queryByRole("alert")).toBeNull();
    unmount();
    render(<Danger />);
    expect(screen.getByRole("alert")).toHaveTextContent("実行に失敗しました");
  });

  it("density を compact にすると、題を 13 px、余白を 8 px にする（apps/playground/adr/dense-text-and-targets.md）", () => {
    render(<Compact />);
    const title = screen.getByText(/./, { selector: "p" });
    expect(getComputedStyle(title).fontSize).toBe("13px");
    expect(getComputedStyle(present(title.parentElement?.parentElement)).paddingTop).toBe("8px");
  });

  it.each([
    ["info", Info],
    ["success", Success],
    ["warning", Warning],
    ["danger", Danger],
    ["danger", Compact],
  ] as const)(
    "%s の知らせは、面と左の線を持たず、24px の印と題を種類の色にし、左ぞろえの置き場でも中央に縦に並べる",
    (tone, Story) => {
      const { container } = render(
        <div style={{ width: "400px", textAlign: "left" }}>
          <Story />
        </div>,
      );
      const root = htmlElement(container.firstElementChild?.firstElementChild);
      const icon = svgElement(root.querySelector("svg"));
      const title = htmlElement(root.querySelector("p"));
      const style = getComputedStyle(root);
      expect(style.backgroundColor).toBe(
        getComputedStyle(htmlElement(container.firstElementChild)).backgroundColor,
      );
      expect(style.borderLeftStyle).toBe("none");
      expect(style.textAlign).toBe("center");
      const iconBox = icon.getBoundingClientRect();
      const titleBox = title.getBoundingClientRect();
      const rootBox = root.getBoundingClientRect();
      expect([iconBox.width, iconBox.height]).toEqual([24, 24]);
      const center = rootBox.left + rootBox.width / 2;
      expect(iconBox.left + iconBox.width / 2).toBeCloseTo(center, 0);
      expect(titleBox.left + titleBox.width / 2).toBeCloseTo(center, 0);
      expect(titleBox.top).toBeGreaterThanOrEqual(iconBox.bottom);
      expect(getComputedStyle(icon).color).toBe(tokenColor(tone));
      expect(getComputedStyle(title).color).toBe(tokenColor(tone));
    },
  );

  it.each([
    ["info", Info],
    ["success", Success],
    ["warning", Warning],
    ["danger", Danger],
  ] as const)("%s の知らせの本文は、題の下に本文の色で置く", (_, Story) => {
    const { container } = render(<Story />);
    const title = htmlElement(container.querySelector("p"));
    const body = htmlElement(title.nextElementSibling);
    expect(getComputedStyle(body).color).toBe(tokenColor("text"));
    expect(body.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom,
    );
  });

  it("切れ目の無い長い行を持つ本文は、狭い置き場からはみ出さず、本文の中で送れる", () => {
    const { container } = render(
      <div style={{ width: "200px" }}>
        <Notice title="実行できませんでした" tone="danger">
          <pre style={{ overflow: "auto" }}>{"x".repeat(200)}</pre>
        </Notice>
      </div>,
    );
    const root = htmlElement(container.firstElementChild?.firstElementChild);
    const line = htmlElement(root.querySelector("pre"));
    const rootBox = root.getBoundingClientRect();
    const lineBox = line.getBoundingClientRect();
    expect(lineBox.left).toBeGreaterThanOrEqual(rootBox.left);
    expect(lineBox.right).toBeLessThanOrEqual(rootBox.right);
    expect(line.scrollWidth).toBeGreaterThan(line.clientWidth);
  });
});
