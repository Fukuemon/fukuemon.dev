import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import * as stories from "./Shape.stories";

const { Overview, BandCurrent } = composeStories(stories);

const styleOf = (name: string) => getComputedStyle(screen.getByRole("button", { name }));

describe("カード", () => {
  it("見本の角を 14px にし、ぼかした薄い影を付ける", () => {
    render(<Overview />);
    const card = getComputedStyle(screen.getByTestId("shape-card"));
    expect({ radius: card.borderTopLeftRadius, shadow: card.boxShadow }).toStrictEqual({
      radius: "14px",
      shadow: "rgba(26, 27, 28, 0.06) 0px 6px 18px 0px",
    });
  });
});

describe("band", () => {
  it("グループの端の角だけを 4 px で丸め、隣の子要素と 1 px 重ねて境の線を 1 本にする", () => {
    render(<Overview />);
    const [first, middle, last] = ["自動", "春", "冬"].map(styleOf);
    expect({
      first: [first?.borderTopLeftRadius, first?.borderTopRightRadius],
      middle: [middle?.borderTopLeftRadius, middle?.marginLeft],
      last: [last?.borderTopLeftRadius, last?.borderBottomRightRadius],
    }).toStrictEqual({
      first: ["4px", "0px"],
      middle: ["0px", "-1px"],
      last: ["0px", "4px"],
    });
  });

  it.each([
    { attribute: "aria-pressed", Story: Overview, names: ["春", "秋"] },
    { attribute: "aria-current", Story: BandCurrent, names: ["朝", "昼"] },
  ])(
    "$attribute で選択中の子要素は、背景と文字の色を反転し、ステッチを文字の色にして手前に出す",
    ({ Story, names }) => {
      render(<Story />);
      const [plain, picked] = names.map(styleOf);
      expect({
        border: plain?.borderTopWidth,
        stitched: plain?.backgroundImage.includes("repeating-linear-gradient"),
        inverted:
          picked?.backgroundColor === plain?.color && picked?.color === plain?.backgroundColor,
        stitchColor: [
          plain?.getPropertyValue("--stitch-color") === "",
          picked?.getPropertyValue("--stitch-color") !== "",
        ],
        zIndex: picked?.zIndex,
      }).toStrictEqual({
        border: "1px",
        stitched: true,
        inverted: true,
        stitchColor: [true, true],
        zIndex: "10",
      });
    },
  );
});
