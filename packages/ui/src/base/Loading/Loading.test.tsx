import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import * as stories from "./Loading.stories";
import { tokenColor } from "../../test/token-color";
import { present } from "../../test/present";

const { Compact, Default } = composeStories(stories);

describe("Loading", () => {
  it("待っていることを status の文で示し、罫の印は読み上げない", () => {
    render(<Default />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("サーバーが待ち受けるのを待っています");
    expect(status.querySelector("[aria-hidden]")).not.toBeNull();
  });

  it("isAnnounced を false にすると、文を出すが status にしない", () => {
    render(<Default isAnnounced={false} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("サーバーが待ち受けるのを待っています")).toBeVisible();
  });

  it("印は、border の色の罫の上で、主の色の罫を loading の動きで動かす", () => {
    render(
      <>
        <Default />
      </>,
    );
    const mark = present(screen.getByRole("status").querySelector("[aria-hidden]"));
    const stroke = getComputedStyle(mark, "::after");
    expect(stroke.animationName).toBe("fd-loading-stroke");
    expect(stroke.animationFillMode).toBe("none");
    expect(stroke.backgroundColor).toBe(tokenColor("primary"));
    expect(mark.getBoundingClientRect().height).toBe(2);
  });

  it("density を compact にすると、文を 13 px にする（apps/playground/adr/dense-text-and-targets.md）", () => {
    render(<Compact />);
    expect(getComputedStyle(screen.getByRole("status")).fontSize).toBe("13px");
  });
});
