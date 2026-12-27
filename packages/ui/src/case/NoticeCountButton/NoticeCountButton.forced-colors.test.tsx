import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import {
  canvas,
  FOCUS_RING,
  outlineAfterTab,
  style,
  useForcedColors,
} from "../../test/forced-colors";
import * as stories from "./NoticeCountButton.stories";

const { Expanded, Five } = composeStories(stories);

describe("NoticeCountButton の forced-colors: active", () => {
  useForcedColors();

  it("境界の 1px の枠と、失敗・注意・お知らせの 3 種類の印と文字を見分けられる（観点 7）", () => {
    render(<Five />);
    const button = screen.getByRole("button");
    const icons = [...button.querySelectorAll("svg")].map((svg) => svg.innerHTML);
    expect({
      width: style(button).borderTopWidth,
      lineStyle: style(button).borderTopStyle,
      visible: style(button).borderTopColor !== canvas(),
      distinctIcons: new Set(icons).size,
      text: button.textContent,
    }).toStrictEqual({
      width: "1px",
      lineStyle: "solid",
      visible: true,
      distinctIcons: 3,
      text: "失敗 2 注意 2 お知らせ 1",
    });
  });

  it("開いているボタンは背景が変わり、Tab でフォーカスの輪が出る", async () => {
    render(<Expanded />);
    const button = screen.getByRole("button");
    expect(style(button).backgroundColor).not.toBe(canvas());
    expect(await outlineAfterTab(button)).toStrictEqual(FOCUS_RING);
  });
});
