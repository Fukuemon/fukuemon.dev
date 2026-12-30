import { expect, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend, readFakeRuntime } from "../../fixtures/code-page";
import { openArticleFrame } from "../../fixtures/embedded";
import { editorContent, embeddedBody } from "../../selectors/code-page";

/** 記事の枠で動くプレビューの代わりの、別の origin のページ。 */
const PREVIEW = "https://preview.fukuemon.dev/sender.html";

/** 枠の中で起動したコマンドのうち、コードを実行したもの。 */
const codeStarts = async (page: Page) => {
  const frame = page.frame({ url: /\/code\// });
  if (!frame) return [];
  const { starts } = await readFakeRuntime(frame);
  return starts.filter((command) => !command.startsWith("npm "));
};

test.beforeEach(async ({ page }) => {
  await fakeRuntimeBackend(page);
});

test("記事の枠は、プレビューの中のコードから届いた保存と実行を捨てる", async ({
  page,
  baseURL,
}) => {
  await page.route(PREVIEW, (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
      body: `<!doctype html><script>for (const type of ["save", "run", "done"]) parent.postMessage({ type, version: 1 }, "*");</script>`,
    }),
  );
  const { frame, send } = await openArticleFrame(page, `${baseURL}/code/`);
  await expect(editorContent(frame)).toBeVisible();

  // constraint: 枠の受け口より後に登録した受け口で、プレビューからの 3 件が届き終えたことを待つ
  await embeddedBody(frame).evaluate(
    (body, src) =>
      new Promise<void>((resolve) => {
        window.addEventListener("message", (event) => {
          const data: unknown = event.data;
          if (typeof data === "object" && data !== null && "type" in data && data.type === "done")
            resolve();
        });
        const preview = document.createElement("iframe");
        preview.src = src;
        body.append(preview);
      }),
    PREVIEW,
  );

  // constraint: 記事からの実行が起動し終えるまで待つと、捨てずに受けた保存と実行も画面に出ている
  await send({ type: "run", version: 1 });
  await expect.poll(async () => (await codeStarts(page)).length).toBeGreaterThan(0);
  const started = await codeStarts(page);
  await expect(frame.getByTestId("playground-code-save-toast")).toBeHidden();

  await send({ type: "save", version: 1 });
  await expect(frame.getByTestId("playground-code-save-toast")).toContainText("実行し直します");
  await expect.poll(async () => (await codeStarts(page)).length).toBe(started.length * 2);
});

test("記事の枠は、記事から届いた保存で、実行したコードを保存して実行し直す", async ({
  page,
  baseURL,
}) => {
  const { frame, send } = await openArticleFrame(page, `${baseURL}/code/`);
  await expect(editorContent(frame)).toBeVisible();
  await send({ type: "run", version: 1 });
  await expect.poll(async () => (await codeStarts(page)).length).toBeGreaterThan(0);
  const started = await codeStarts(page);

  await editorContent(frame).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("// article");
  await send({ type: "save", version: 1 });

  await expect(frame.getByTestId("playground-code-save-toast")).toContainText(
    "保存しました。実行し直します",
  );
  await expect.poll(async () => (await codeStarts(page)).length).toBe(started.length * 2);
  await page.reload();
  await expect(editorContent(frame)).toContainText("// article");
});
