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
import * as stories from "./Toast.stories";

const { Danger, Info, Success, Warning, WithUndo } = composeStories(stories);

describe("Toast の forced-colors: active", () => {
  useForcedColors();

  it("影が消えても、背景と違う色の 1px の枠で境界を示す", () => {
    render(<Danger />);
    const toast = screen.getByRole("region");
    expect({
      width: style(toast).borderTopWidth,
      lineStyle: style(toast).borderTopStyle,
      visible: style(toast).borderTopColor !== canvas(),
    }).toStrictEqual({ width: "1px", lineStyle: "solid", visible: true });
  });

  it("4 種類すべてが色以外（印の形と読み上げる種類の文字）で見分けられる", () => {
    const shapes = [
      ["danger", Danger, "失敗"],
      ["warning", Warning, "注意"],
      ["info", Info, "お知らせ"],
      ["success", Success, "完了"],
    ] as const;
    const seen = new Set<string>();
    for (const [tone, Story, label] of shapes) {
      const rendered = render(<Story />);
      const region = screen.getByRole("region");
      const icon = region.querySelector("svg");
      const signature = icon?.innerHTML ?? "";
      expect(region.textContent?.startsWith(`${label}:`)).toBe(true);
      expect(region.getAttribute("data-toast-tone")).toBe(tone);
      expect(signature.length).toBeGreaterThan(0);
      seen.add(signature);
      rendered.unmount();
    }
    expect(seen.size).toBe(4);
  });

  it("Tab のキーでフォーカスを受けると、閉じるボタンと「取り消す」ボタンにフォーカスの輪が出る", async () => {
    const first = render(<Danger />);
    expect(
      await outlineAfterTab(screen.getByRole("button", { name: "知らせを閉じる" })),
    ).toStrictEqual(FOCUS_RING);
    first.unmount();

    render(<WithUndo />);
    expect(await outlineAfterTab(screen.getByRole("button", { name: "取り消す" }))).toStrictEqual(
      FOCUS_RING,
    );
  });
});
