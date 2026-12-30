import { expect, test } from "@playwright/test";

import { openEmbeddedSql } from "../../fixtures/embedded";
import { breakStorageUntilRepaired, repairStorage } from "../../fixtures/storage";
import { embeddedBody, embeddedFocus, sqlContent } from "../../selectors/code-page";

test("記事に埋め込んだ SQL の画面は、保存の失敗の Toast の「保存」でキーボードだけでやり直せる", async ({
  page,
}) => {
  await breakStorageUntilRepaired(page);
  const frame = await openEmbeddedSql(page);
  const content = sqlContent(frame);
  const toast = frame.getByTestId("playground-code-toast");
  const action = frame.getByTestId("playground-code-toast-action");

  await content.focus();
  await page.keyboard.type("-- a");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(toast).toContainText("保存できませんでした");

  await page.keyboard.press("F6");
  await expect(action).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(toast).toContainText("保存できませんでした");
  await expect(action).toBeFocused();

  await repairStorage(embeddedBody(frame));
  await page.keyboard.press("Enter");

  await expect(frame.getByTestId("playground-code-save-toast")).toContainText("保存しました");
  await expect(action).toBeHidden();
  // constraint: 件数のボタンは通知と一緒に消えるので、閉じるボタンと同じ順の次の戻し先（下のパネルの選んでいるタブ）に移る
  await expect(embeddedFocus(frame)).toHaveAttribute("aria-selected", "true");
});

test("単独の SQL の画面の保存の失敗の Toast には、ボタンを置かない", async ({ page }) => {
  await breakStorageUntilRepaired(page);
  await page.goto("/code/?runtimes=sql");
  await sqlContent(page).focus();
  await page.keyboard.type("-- a");
  await page.keyboard.press("ControlOrMeta+s");

  await expect(page.getByTestId("playground-code-toast")).toContainText("保存できませんでした");
  await expect(page.getByTestId("playground-code-toast-action")).toBeHidden();
});
