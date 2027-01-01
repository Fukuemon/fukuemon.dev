import { expect, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { editorContent, sqlContent } from "../../selectors/code-page";

const resetFromMenu = async (page: Page) => {
  await page.getByTestId("playground-code-menu").click();
  await page.getByTestId("playground-code-menu-reset").click();
  await expect(page.getByTestId("playground-code-undo")).toBeVisible();
};

const save = async (page: Page) => {
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByTestId("playground-code-save-status")).toContainText("保存済み");
};

test("Node の画面は、「取り消す」が出ている間に読み込み直すと、戻す前の内容が出る", async ({
  page,
}) => {
  await fakeRuntimeBackend(page);
  await page.goto("/code/");
  await editorContent(page).focus();
  await page.keyboard.type("// edited");
  await save(page);

  await resetFromMenu(page);
  await expect(editorContent(page)).not.toContainText("// edited");
  await page.reload();

  await expect(editorContent(page)).toContainText("// edited");
});

test("SQL の画面は、「取り消す」が出ている間に読み込み直すと、戻す前の SQL が出る", async ({
  page,
}) => {
  await page.goto("/code/?runtimes=sql");
  await sqlContent(page).focus();
  await page.keyboard.type("-- edited");
  await save(page);

  await resetFromMenu(page);
  await expect(sqlContent(page)).not.toContainText("-- edited");
  await page.reload();

  await expect(sqlContent(page)).toContainText("-- edited");
});

/** 移り先への移動を取り消して今のページを残し、bfcache から戻ったときの pageshow を出す。 */
const switchSampleThenReturn = async (page: Page, id: string) => {
  await page.evaluate((target) => {
    window.navigation.addEventListener("navigate", (event) => {
      if (!event.destination.url.includes(`sample=${target}`)) return;
      event.preventDefault();
      document.documentElement.dataset["left"] = "true";
    });
  }, id);
  await resetFromMenu(page);
  await page.getByTestId("playground-code-sample-menu").click();
  await page.getByTestId(`playground-code-sample-item-${id}`).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset["left"]))
    .toBe("true");
  const reloaded = page.waitForEvent("load");
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
  );
  await reloaded;
};

for (const { name, url, content, fake } of [
  {
    name: "Node",
    url: "/code/?runtimes=node&sample=node-http",
    content: editorContent,
    fake: true,
  },
  { name: "SQL", url: "/code/?runtimes=sql&sample=postgresql", content: sqlContent, fake: false },
]) {
  test(`${name} の画面は、確定待ちの間にサンプルを切り替えた後に bfcache から戻ると、初期の状態を出す`, async ({
    page,
  }) => {
    if (fake) await fakeRuntimeBackend(page);
    await page.goto(url);
    await content(page).focus();
    await page.keyboard.type("// edited");
    await save(page);

    await switchSampleThenReturn(page, "hono");

    await expect(content(page)).toBeVisible();
    await expect(content(page)).not.toContainText("// edited");
  });
}
