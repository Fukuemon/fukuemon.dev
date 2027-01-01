import { expect, type Page, test } from "@playwright/test";

import { closeFileButton, editorContent, focused, treeItem } from "../../selectors/code-page";
import { openCode } from "./steps";

const TYPED = "typed-after-close";

/** App.jsx と package.json のタブを開き、package.json を選んでエディタにフォーカスを置く */
async function openTwoFiles(page: Page) {
  await openCode(page, "?sample=react-vite");
  await expect(editorContent(page)).toContainText("useState");
  await treeItem(page, "package.json").click();
  await expect(editorContent(page)).toContainText("playground-react");
  await editorContent(page).click();
}

test("選んでいないタブの閉じるボタンをマウスで押しても、続けて打った文字がエディタに入ること", async ({
  page,
}) => {
  await openTwoFiles(page);
  await closeFileButton(page, "App.jsx").click();
  await expect(closeFileButton(page, "App.jsx")).toHaveCount(0);
  await page.keyboard.type(TYPED);

  await expect(editorContent(page)).toContainText(TYPED);
  await expect(focused(page)).toContainText("playground-react");
});

test.describe("触る端末", () => {
  test.use({ hasTouch: true });

  test("閉じるボタンを押すと、タブが閉じること", async ({ page }) => {
    await openTwoFiles(page);
    await closeFileButton(page, "App.jsx").tap();

    await expect(closeFileButton(page, "App.jsx")).toHaveCount(0);
    await expect(closeFileButton(page, "package.json")).toHaveCount(1);
  });
});
