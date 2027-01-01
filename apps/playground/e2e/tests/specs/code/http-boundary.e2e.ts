import { expect, test } from "@playwright/test";

import { emitFakeHttp, fakeRuntimeBackend } from "../../fixtures/code-page";
import {
  anyTab,
  httpDetailArea,
  httpDetailSurface,
  httpListSurface,
  narrowLogTab,
  paneSeparator,
  runButton,
} from "../../selectors/code-page";

const UNPAINTED = "rgba(0, 0, 0, 0)";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test("スマホの「ネットワーク」は、仕切りを帯にし、詳細を別の面の色で塗る", async ({ page }) => {
  await fakeRuntimeBackend(page);
  await page.goto("/code/");
  await expect(runButton(page)).toBeVisible();
  await narrowLogTab(page).click();
  await expect.poll(() => page.evaluate("typeof window.__fakeRuntime?.emitHttp")).toBe("function");
  await emitFakeHttp(page, "/src/App.jsx");
  await anyTab(page, "ネットワーク（1）").click();

  const separator = paneSeparator(page, "HTTP の一覧の高さ");
  await expect(separator).toHaveCSS("height", "44px");
  await expect(separator).not.toHaveCSS("background-color", UNPAINTED);
  await expect(httpDetailArea(page)).not.toHaveCSS("background-color", UNPAINTED);
  const listColor = await httpListSurface(page).evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
  await expect(httpDetailSurface(page)).not.toHaveCSS("background-color", listColor);
});
