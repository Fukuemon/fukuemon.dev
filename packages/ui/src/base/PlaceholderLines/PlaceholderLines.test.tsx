import { composeStories } from "@storybook/react-vite";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import * as stories from "./PlaceholderLines.stories";
import { present } from "../../test/present";

const { Default, Many } = composeStories(stories);

const lines = (container: HTMLElement) =>
  present(container.querySelector("[data-placeholder-lines]"));

describe("PlaceholderLines", () => {
  it("count の本数の線を、読み上げない要素に出す", () => {
    const { container } = render(<Many />);
    expect(lines(container).children).toHaveLength(8);
    expect(lines(container).getAttribute("aria-hidden")).toBe("true");
  });

  it("線は動かさない", () => {
    const { container } = render(<Default />);
    for (const line of lines(container).children) {
      expect(getComputedStyle(line).animationName).toBe("none");
    }
  });
});
