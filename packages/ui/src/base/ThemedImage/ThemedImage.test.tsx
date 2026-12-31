import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import * as stories from "./ThemedImage.stories";
import { setEmulatedMedia } from "../../test/forced-colors";

const { Default } = composeStories(stories);

const setScheme = (value: "light" | "dark") =>
  setEmulatedMedia([{ name: "prefers-color-scheme", value }]);

const shownNames = () => screen.getAllByRole("img").map((img) => img.getAttribute("alt"));

describe("ThemedImage", () => {
  afterEach(async () => {
    delete document.documentElement.dataset["theme"];
    await setScheme("light");
  });

  it.each([
    ["light", undefined, "昼の庭"],
    ["dark", undefined, "夜の庭"],
    ["light", "dark", "夜の庭"],
    ["dark", "light", "昼の庭"],
  ] as const)(
    "OS の設定が %s で data-theme が %s なら、%s の 1 枚だけを読み上げる",
    async (scheme, theme, name) => {
      await setScheme(scheme);
      if (theme) document.documentElement.dataset["theme"] = theme;
      render(<Default />);
      expect(shownNames()).toStrictEqual([name]);
    },
  );

  it.each([
    ["light", "none", "block", "夜の庭"],
    ["dark", "block", "none", "昼の庭"],
  ] as const)(
    "テーマが %s でも、祖先のカスタムプロパティの指定が優先する",
    async (scheme, light, dark, name) => {
      await setScheme(scheme);
      const { container } = render(<Default />);
      container.style.setProperty("--themed-image-light", light);
      container.style.setProperty("--themed-image-dark", dark);
      expect(shownNames()).toStrictEqual([name]);
    },
  );

  it("2 枚とも、遅れて読み込む", () => {
    const { container } = render(<Default />);
    expect(
      [...container.querySelectorAll("img")].map((img) => img.getAttribute("loading")),
    ).toStrictEqual(["lazy", "lazy"]);
  });
});
