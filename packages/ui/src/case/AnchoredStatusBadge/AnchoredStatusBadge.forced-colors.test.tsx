import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import {
  canvas,
  FOCUS_RING,
  outlineAfterTab,
  style,
  useForcedColors,
} from "../../test/forced-colors";
import * as stories from "./AnchoredStatusBadge.stories";

const { Danger, Warning } = composeStories(stories);

describe("AnchoredStatusBadge の forced-colors: active", () => {
  useForcedColors();

  it("バッジは背景と違う色の 1px の枠を持ち、詳細を開いたバッジは塗りが閉じたバッジと違う", async () => {
    render(
      <>
        <Danger />
        <Warning />
      </>,
    );
    const opened = screen.getByRole("button", { name: "起動に失敗" });
    const closed = screen.getByRole("button", { name: "保存できません" });
    await userEvent.click(opened);
    expect({
      width: style(closed).borderTopWidth,
      visible: style(closed).borderTopColor !== canvas(),
      fillDiffers: style(opened).backgroundColor !== style(closed).backgroundColor,
      openedEdgeVisible: style(opened).borderTopColor !== canvas(),
    }).toStrictEqual({ width: "1px", visible: true, fillDiffers: true, openedEdgeVisible: true });
  });

  it("詳細は、影が消えても、背景と違う色の 1px の枠で境界を示す", async () => {
    render(<Danger />);
    await userEvent.click(screen.getByRole("button", { name: "起動に失敗" }));
    const panel = screen.getByRole("region");
    expect({
      width: style(panel).borderTopWidth,
      visible: style(panel).borderTopColor !== canvas(),
    }).toStrictEqual({ width: "1px", visible: true });
  });

  it("Tab のキーでフォーカスを受けると、バッジと詳細の閉じるボタンにフォーカスの輪が出る", async () => {
    render(<Danger />);
    const badge = screen.getByRole("button", { name: "起動に失敗" });
    expect(await outlineAfterTab(badge)).toStrictEqual(FOCUS_RING);
    await userEvent.keyboard("{Enter}");
    expect(
      await outlineAfterTab(screen.getByRole("button", { name: "詳細を閉じる" })),
    ).toStrictEqual(FOCUS_RING);
  });
});
