import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  editorContent,
  resultCell,
  sqlContent,
} from "../../../../../playground/e2e/tests/selectors/code-page";
import { connectRealPlayground, firstEmbedAsSql } from "../../fixtures/real-playground";
import { codeOpen, paneBar } from "../../selectors/article-body";
import { frameCodeLines, frameRoot, realFrame } from "../../selectors/real-frame";

const ARTICLE = "https://fukuemon.dev/articles/article-elements/playground-node/";
const LINES = Array.from({ length: 120 }, (_, index) => `// ${index + 1}`).join("\n");

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const openPane = async (page: Page, baseURL: string, rewrite?: (html: string) => string) => {
  await connectRealPlayground(page, baseURL, rewrite);
  await page.goto(ARTICLE);
  await codeOpen(page).click();
};

/** 送れる祖先を末尾まで送ってから、target の下端が記事のバーの上端より下にはみ出す高さ（px）を返す */
const underBarAtEnd = async (page: Page, target: Locator) => {
  await target.evaluate((element) => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(node).overflowY))
        node.scrollTop = node.scrollHeight;
    }
  });
  const [box, bar] = await Promise.all([target.boundingBox(), paneBar(page).boundingBox()]);
  if (!box || !bar) return Number.POSITIVE_INFINITY;
  return box.y + box.height - bar.y - 1;
};

test("記事の枠のエディタは、末尾まで送ると最後の行が記事のバーの上に出る", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "");
  const content = editorContent(realFrame(page));
  await expect(content).toBeVisible();
  await content.fill(LINES);
  const last = frameCodeLines(realFrame(page)).last();
  await expect(last).toHaveText("// 120");

  await expect.poll(() => underBarAtEnd(page, last)).toBeLessThanOrEqual(0);
  await expect(frameRoot(realFrame(page))).toHaveAttribute("style", /--app-pane-tabs-bar-room/);
});

test("記事の枠の SQL の結果は、末尾まで送ると最後の行が記事のバーの上に出る", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "", firstEmbedAsSql);
  const content = sqlContent(realFrame(page));
  await expect(content).toBeVisible();
  await content.fill("select * from generate_series(1, 60) as n;");
  await content.press("ControlOrMeta+Enter");
  const last = resultCell(realFrame(page), "60").last();
  await expect(last).toBeAttached();

  await expect.poll(() => underBarAtEnd(page, last)).toBeLessThanOrEqual(0);
});
