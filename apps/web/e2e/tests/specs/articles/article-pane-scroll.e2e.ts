import { expect, test, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { openKeyboard } from "../../../../../playground/e2e/tests/fixtures/keyboard";
import { present } from "../../fixtures/present";
import { stubConnectedPlayground } from "../../fixtures/stub-playground";
import { center, fingers, rest } from "../../fixtures/touch";
import {
  barPane,
  barSave,
  codeOpen,
  dialogPane,
  dialogSave,
  embedFrameHeading,
  discardDialog,
  frameReceived,
  paneDismiss,
  sheetDialog,
  sheetGrab,
  sheetGrabLine,
  sheetPane,
  sheetPaneSplit,
  splitLine,
} from "../../selectors/article-body";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
const OAUTH = "article-detail-playground-open-oauth-code-flow";

const frameUrls = (page: Page) => () =>
  page
    .frames()
    .map((frame) => frame.url())
    .join(" ");

const frames = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

const readOauth = (page: Page) =>
  page.getByTestId(OAUTH).evaluate((button) => button.scrollIntoView({ block: "start" }));

/** 面を開き、起動していない枠との接続を待つ */
async function openConnected(page: Page) {
  await page.goto(ARTICLE);
  await page.getByTestId(SERVER).click();
  await expect(frameReceived(page, "connect")).toHaveCount(1);
}

const removeAfterLastSection = (page: Page) =>
  page.getByTestId(OAUTH).evaluate((button) => {
    let node: Element | null = button.closest(".playground-code") ?? button;
    node.querySelector(".expressive-code")?.remove();
    while (node && node !== document.body) {
      let sibling = node.nextElementSibling;
      while (sibling) {
        const next = sibling.nextElementSibling;
        if (!sibling.matches("[data-article-playground]")) sibling.remove();
        sibling = next;
      }
      node = node.parentElement;
    }
  });

/** 最後の節の埋め込みを上端から 140px に置き、残りのスクロールを 300px にする */
async function placeLastSectionNearEnd(page: Page): Promise<void> {
  // constraint: 公開の記事は最後の節のコードと後ろの本文が長いので、消して末尾を近くする
  await removeAfterLastSection(page);
  await page.getByTestId(OAUTH).evaluate((button) => {
    const embed = button.closest(".playground-code") ?? button;
    const spacer = document.createElement("div");
    embed.after(spacer);
    const toTop = () => scrollBy(0, embed.getBoundingClientRect().top - 140);
    toTop();
    const remaining = document.documentElement.scrollHeight - innerHeight - scrollY;
    spacer.style.height = `${Math.max(0, 300 - remaining)}px`;
    toTop();
  });
}

test.describe("大きさと面の開閉の後のスクロール（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("大きさの変更で起きたスクロールでは、節のコードを替えず、次のスクロールで替えること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await barPane(page, "article").click();
    await page.evaluate((id) => {
      addEventListener(
        "resize",
        () => document.querySelector(`[data-testid="${id}"]`)?.scrollIntoView({ block: "start" }),
        { once: true },
      );
    }, OAUTH);
    await page.setViewportSize({ width: 390, height: 700 });
    await rest(page, 300);
    expect(frameUrls(page)()).not.toContain("oauth-code-flow");
    await page.mouse.wheel(0, -20);
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
  });

  test("面を閉じて起きたスクロールでは、節のコードを替えず、次のスクロールで替えること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await placeLastSectionNearEnd(page);
    await rest(page, 300);
    expect(frameUrls(page)()).not.toContain("oauth-code-flow");
    const before = await page.evaluate(() => scrollY);
    await barPane(page, "article").click();
    await rest(page, 300);
    // constraint: 面を閉じて位置が詰まらないと、判定を止めなくても通る
    expect(await page.evaluate(() => scrollY)).toBeLessThan(before);
    expect(frameUrls(page)()).not.toContain("oauth-code-flow");
    await page.mouse.wheel(0, -20);
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
  });

  test("拡大だけが起きたときのスクロールでは、節のコードを替えないこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await barPane(page, "article").click();
    await rest(page, 300);
    await page.evaluate((id) => {
      window.visualViewport?.addEventListener(
        "resize",
        () => document.querySelector(`[data-testid="${id}"]`)?.scrollIntoView({ block: "start" }),
        { once: true },
      );
    }, OAUTH);
    await openKeyboard(page, 0, { scale: 2 });
    await rest(page, 300);
    expect(frameUrls(page)()).not.toContain("oauth-code-flow");
    await page.mouse.wheel(0, -20);
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
  });

  test("大きさを変えた後の 1 回目のスクロールで、節のコードに替わること", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await barPane(page, "article").click();
    await page.setViewportSize({ width: 390, height: 700 });
    await frames(page);
    await step(page, "もし 1 回のスクロールで次の節へ移る", async () => {
      await readOauth(page);
    });
    await check(page, "ならば 次の節の教材に替わる", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
    });
  });
});

test.describe("大きさと面の開閉の後のスクロール（幅 1280）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("仕切りを動かして起きたスクロールでは、節のコードを替えず、次のスクロールで替えること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await page.evaluate((id) => {
      document
        .querySelector("[data-split]")
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      document.querySelector(`[data-testid="${id}"]`)?.scrollIntoView({ block: "start" });
    }, OAUTH);
    await rest(page, 300);
    expect(frameUrls(page)()).not.toContain("oauth-code-flow");
    await page.mouse.wheel(0, -20);
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
  });

  test("面を閉じて起きたスクロールでは、節のコードを替えず、次のスクロールで替えること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await page.evaluate((id) => {
      document.querySelector<HTMLElement>("[data-dismiss]")?.click();
      document.querySelector(`[data-testid="${id}"]`)?.scrollIntoView({ block: "start" });
    }, OAUTH);
    await rest(page, 300);
    await expect(paneDismiss(page)).toBeHidden();
    expect(frameUrls(page)()).not.toContain("oauth-code-flow");
    await page.mouse.wheel(0, -20);
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
  });
});

test.describe("全面の面（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("面とバーを含む要素がダイアログになり、下の「保存」に届くこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await check(page, "ならば 半分では、ダイアログにしない", async () => {
      await expect(sheetDialog(page)).toHaveCount(0);
    });
    await step(page, "もし 全面にする", async () => {
      await sheetGrab(page).press("Enter");
    });
    await check(page, "ならば ダイアログの中に面と「保存」がある", async () => {
      await expect(sheetDialog(page)).toHaveAttribute("aria-modal", "true");
      await expect(dialogSave(page)).toBeVisible();
      await expect(dialogPane(page)).toHaveCount(1);
      await expect(barSave(page)).toBeVisible();
      await expect(discardDialog(page)).toBeHidden();
    });
  });
});

test.describe("検証の関数を読み込めないとき", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("幅を広げて戻しても、枠へ接続を知らせないこと", async ({ page }) => {
    await page.route("**/_astro/messages*.js", (route) => route.abort());
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await codeOpen(page).click();
    // constraint: 接続しない枠は何も受け取らないので、枠の見出しで読み込みを待つ
    await expect(embedFrameHeading(page)).toBeVisible();
    await rest(page, 300);
    await page.setViewportSize({ width: 1024, height: 768 });
    await rest(page, 300);
    await page.setViewportSize({ width: 390, height: 844 });
    await rest(page, 300);
    await expect(frameReceived(page, "connect")).toHaveCount(0);
  });
});

test.describe("強制カラー", () => {
  for (const [name, width, line] of [
    ["面の取っ手", 390, sheetGrabLine],
    ["仕切りの取っ手", 1280, splitLine],
  ] as const) {
    test(`${name}の線が見えること`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: "active" });
      await page.setViewportSize({ width, height: 800 });
      await stubConnectedPlayground(page);
      await openConnected(page);
      const style = await line(page).evaluate((element) => {
        const target = element.matches("[data-split]") ? "::after" : undefined;
        const computed = getComputedStyle(element, target);
        return { style: computed.borderTopStyle, width: parseFloat(computed.borderTopWidth) };
      });
      expect(style.style).toBe("solid");
      expect(style.width).toBeGreaterThan(0);
    });
  }
});

test.describe("タッチの端末の仕切り", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("中心から 20px 離れた所を引くと、仕切りが動くこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await sheetPane(page).evaluate((element) =>
      Promise.all(element.getAnimations().map((animation) => animation.finished)),
    );
    expect(present(await sheetPaneSplit(page).boundingBox()).width).toBeGreaterThanOrEqual(44);
    const paneWidth = async () => present(await sheetPane(page).boundingBox()).width;
    const before = await paneWidth();
    const middle = await center(sheetPaneSplit(page));
    const finger = await fingers(page);
    const from = { x: middle.x - 20, y: middle.y };
    await finger.drag(from, { x: from.x - 100, y: from.y });
    await expect.poll(paneWidth).toBeGreaterThan(before);
  });
});
