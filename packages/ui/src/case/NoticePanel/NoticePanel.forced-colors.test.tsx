import { composeStories } from "@storybook/react-vite";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import {
  canvas,
  FOCUS_RING,
  outlineAfterTab,
  style,
  useForcedColors,
} from "../../test/forced-colors";
import * as stories from "./NoticePanel.stories";

const { FiveItems } = composeStories(stories);

describe("NoticePanel の forced-colors: active", () => {
  useForcedColors();

  it("面の境界の 1px の枠と、失敗・注意・お知らせの 3 種類の印と文字を見分けられる（観点 7）", () => {
    render(<FiveItems />);
    const dialog = screen.getByRole("dialog", { name: "お知らせ" });
    const icons = [...dialog.querySelectorAll("li svg")].map((svg) => svg.innerHTML);
    const labels = [...dialog.querySelectorAll("li em")].map((em) => em.textContent);
    expect({
      width: style(dialog).borderTopWidth,
      lineStyle: style(dialog).borderTopStyle,
      visible: style(dialog).borderTopColor !== canvas(),
      distinctIcons: new Set(icons).size,
      kinds: new Set(labels),
    }).toStrictEqual({
      width: "1px",
      lineStyle: "solid",
      visible: true,
      distinctIcons: 3,
      kinds: new Set(["失敗", "注意", "お知らせ"]),
    });
  });

  it("Tab のキーで閉じるボタンにフォーカスの輪が出る", async () => {
    render(<FiveItems />);
    const close = within(screen.getByRole("dialog", { name: "お知らせ" })).getByRole("button", {
      name: "お知らせを閉じる",
    });
    expect(await outlineAfterTab(close)).toStrictEqual(FOCUS_RING);
  });
});
