import { expect, type Page } from "@playwright/test";

import { htmlElement } from "../../selectors/garden";
import { presetSettings } from "./preset-settings";
import { seenBefore } from "./seen-before";

/** イントロを出さず、アニメーションを止めて、夏の昼の庭を開く。舞う物が無く、SwiftShader の描画が軽い */
export const openStillGarden = async (page: Page) => {
  await seenBefore(page);
  await presetSettings(page, { motion: "off", season: "summer", time: "day" });
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
};
