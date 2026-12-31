import { expect, type Locator, type Page, test } from "@playwright/test";

import { fakeInstallExitCode, fakeRuntimeBackend, readFakeRuntime } from "../../fixtures/code-page";
import { openProjectFrame } from "../../fixtures/connected";
import { openArticleFrame } from "../../fixtures/embedded";
import {
  editorContent,
  embeddedBody,
  noticeAction,
  noticeCount,
  panelTab,
  panelTabList,
  panelTabs,
} from "../../selectors/code-page";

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
  // constraint: プレビューの実行が記事の実行と重なると区別できないので、記事の実行が起動した後にプレビューを読み込む
  await send({ type: "run", version: 1 });
  await expect.poll(async () => (await codeStarts(page)).length).toBeGreaterThan(0);
  const started = await codeStarts(page);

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

  await expect(frame.getByTestId("playground-code-save-toast")).toBeHidden();
  expect(await codeStarts(page)).toStrictEqual(started);

  // constraint: 記事の保存の実行し直しが 1 回分だけ増えることで、遅れて起動したプレビューの実行が無いことも分かる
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

/** タブの全体が、並びの中に見えているか。 */
const visibleInStrip = (tab: Locator) =>
  tab.evaluate((element) => {
    const strip = element.closest('[role="tablist"]')?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return !!strip && box.left >= strip.left - 0.5 && box.right <= strip.right + 0.5;
  });

test("記事の枠の段を送っても、記事のページは動かない", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 420, height: 900 });
  await fakeInstallExitCode(page, 1);
  const { frame, send } = await openProjectFrame(page, baseURL ?? "", "node-db");
  await expect(editorContent(frame)).toBeVisible();
  // constraint: 枠の全体が画面に入る位置まで記事を送ると、Playwright が押す前に記事を送ることがない
  await page.evaluate(() => {
    document.body.style.padding = "300px 0";
    const iframe = document.querySelector("iframe");
    if (iframe) Object.assign(iframe.style, { width: "420px", height: "700px" });
    window.scrollTo(0, 250);
  });
  const position = () =>
    page.evaluate(() => [
      window.scrollX,
      window.scrollY,
      document.querySelector("iframe")?.getBoundingClientRect().top,
    ]);
  const before = [0, 250, 50];
  expect(await position()).toStrictEqual(before);
  await send({ type: "connect", version: 1, controlsPanes: false });
  await send({ type: "run", version: 1 });

  const log = panelTab(frame, "ログ");
  await log.click();
  await panelTabList(frame).evaluate((list) => {
    list.scrollLeft = list.scrollWidth;
  });
  expect(await visibleInStrip(log)).toBe(false);
  await noticeCount(frame).click();
  await noticeAction(frame, "ログを見る").click();
  await expect.poll(() => visibleInStrip(log)).toBe(true);
  expect(await position()).toStrictEqual(before);

  const er = panelTab(frame, "ER 図");
  await er.click();
  await send({ type: "connect", version: 1, controlsPanes: true });
  await expect(panelTabs(frame)).toBeHidden();
  await send({ type: "connect", version: 1, controlsPanes: false });
  await expect(er).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => visibleInStrip(er)).toBe(true);
  expect(await position()).toStrictEqual(before);
});
