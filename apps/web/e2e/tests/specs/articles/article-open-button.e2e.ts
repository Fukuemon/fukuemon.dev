import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { stubConnectedPlayground } from "../../fixtures/stub-playground";
import {
  articlePane,
  barPane,
  paneDismiss,
  playgroundEmbedFrame,
} from "../../selectors/article-body";
import { textContrast } from "../../widgets/actions/text-contrast";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
const OAUTH = "article-detail-playground-open-oauth-code-flow";

/** AA の本文の文字に要るコントラスト比 */
const TEXT_CONTRAST = 4.5;

/** 色の式を、ブラウザが計算した値にする */
const resolvedColor = (page: Page, value: string) =>
  page.evaluate((color) => {
    const probe = document.createElement("span");
    probe.style.color = color;
    document.body.append(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    return computed;
  }, value);

const token = (page: Page, name: string) => resolvedColor(page, `var(${name})`);

const stitch = (page: Page, name: string) =>
  resolvedColor(page, `color-mix(in srgb, var(${name}) 70%, transparent)`);

const expectFilled = async (page: Page, button: Locator) => {
  await expect(button).toHaveCSS("background-color", await token(page, "--app-color-primary"));
  await expect(button).toHaveCSS("color", await token(page, "--app-color-text-inverse"));
  await expect(button).toHaveCSS("box-shadow", "none");
  expect(await button.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
    await stitch(page, "--app-color-text-inverse"),
  );
};

const expectOutlined = async (page: Page, button: Locator) => {
  await expect(button).toHaveCSS("background-color", await token(page, "--app-color-surface"));
  await expect(button).toHaveCSS("color", await token(page, "--app-color-primary"));
  await expect(button).not.toHaveCSS("box-shadow", "none");
  expect(await button.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
    await token(page, "--app-color-border-field"),
  );
};

// constraint: 枠は代わりのページなので、中身は axe の対象にしない
const violations = async (page: Page) =>
  (await new AxeBuilder({ page }).exclude(".playground-embed-frame").analyze()).violations;

for (const viewport of [
  { width: 390, height: 664 },
  { width: 1280, height: 800 },
]) {
  test.describe(`記事の「エディタで開く」（幅 ${viewport.width}）`, () => {
    test.use({ viewport });

    test("面を開く前は緑、開いている間は 2 つとも白、閉じると緑に戻ること", async ({ page }) => {
      await stubConnectedPlayground(page);
      await page.goto(ARTICLE);
      const server = page.getByTestId(SERVER);
      const oauth = page.getByTestId(OAUTH);
      await check(page, "ならば 2 つのボタンが緑で塗られている", async () => {
        await expectFilled(page, server);
        await expectFilled(page, oauth);
      });
      await step(page, "もし 片方の「エディタで開く」を押す", async () => {
        await server.click();
      });
      await check(page, "ならば 2 つのボタンが白くなる", async () => {
        await expect(playgroundEmbedFrame(page)).toBeVisible();
        await expectOutlined(page, server);
        await expectOutlined(page, oauth);
      });
      await step(page, "もし 面を閉じる", async () => {
        if (viewport.width < 768) await barPane(page, "article").click();
        else await paneDismiss(page).click();
        // constraint: ポインタがボタンの上に残ると、重ねたときの色になる
        await page.mouse.move(0, 0);
      });
      await check(page, "ならば 2 つのボタンが緑に戻る", async () => {
        await expect(articlePane(page)).toBeHidden();
        await expectFilled(page, server);
        await expectFilled(page, oauth);
      });
    });
  });
}

test.describe("記事の「エディタで開く」にポインタを重ねる", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("緑のボタンは濃い緑になり、面を開いている間の白いボタンは変わらないこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    const server = page.getByTestId(SERVER);
    await step(page, "もし 緑のボタンにポインタを重ねる", async () => {
      await server.hover();
    });
    await check(page, "ならば 塗りが濃い緑になる", async () => {
      await expect(server).toHaveCSS(
        "background-color",
        await token(page, "--app-color-primary-hover"),
      );
    });
    await step(page, "もし 面を開いて、白いボタンにポインタを重ねる", async () => {
      await server.click();
      await expect(playgroundEmbedFrame(page)).toBeVisible();
      await page.getByTestId(OAUTH).hover();
    });
    await check(page, "ならば 白のままである", async () => {
      await expectOutlined(page, page.getByTestId(OAUTH));
    });
  });
});

test.describe("記事の「エディタで開く」を印刷する", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("面を開く前も開いている間も、白いボタンになること", async ({ page }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    const server = page.getByTestId(SERVER);
    const expectPrinted = async () => {
      await page.emulateMedia({ media: "print" });
      await expectOutlined(page, server);
      await expect(server).toHaveCSS(
        "box-shadow",
        `${await token(page, "--app-color-border-field")} 0px 0px 0px 1px inset`,
      );
      await page.emulateMedia({ media: "screen" });
    };
    await check(page, "ならば 開く前のボタンは、印刷では白い", expectPrinted);
    await step(page, "もし 開く前のボタンにポインタを重ねる", async () => {
      await server.hover();
    });
    await check(page, "ならば ポインタを重ねたままでも、印刷では白い", expectPrinted);
    await step(page, "もし 「エディタで開く」を押す", async () => {
      await server.click();
      await expect(playgroundEmbedFrame(page)).toBeVisible();
    });
    await check(page, "ならば 開いた後のボタンも、印刷では白い", expectPrinted);
  });
});

test.describe("記事のプログラムを読み込めなかった「エディタで開く」", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("緑のままで、押しても面が開かないこと", async ({ page }) => {
    await page.route("**/*.js", (route) => route.abort());
    await page.goto(ARTICLE);
    const server = page.getByTestId(SERVER);
    await step(page, "もし 「エディタで開く」を押す", async () => {
      await server.click();
      await page.mouse.move(0, 0);
    });
    await check(page, "ならば 緑のままで、面も iframe も出ない", async () => {
      await expectFilled(page, server);
      await expect(playgroundEmbedFrame(page)).toHaveCount(0);
      await expect(articlePane(page)).toBeHidden();
    });
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`記事の「エディタで開く」（${colorScheme}）`, () => {
    test.use({ viewport: { width: 1280, height: 800 }, colorScheme });

    test("文字と塗りのコントラスト比が 4.5:1 以上で、面を開く前後とも axe の違反が 0 件になること", async ({
      page,
    }) => {
      await stubConnectedPlayground(page);
      await page.goto(ARTICLE);
      const server = page.getByTestId(SERVER);
      await check(page, "ならば 緑のボタンの文字が読め、違反が無い", async () => {
        await expectFilled(page, server);
        expect(await textContrast(server)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
        expect(await violations(page)).toStrictEqual([]);
      });
      await step(page, "もし 「エディタで開く」を押す", async () => {
        await server.click();
        await expect(playgroundEmbedFrame(page)).toBeVisible();
      });
      await check(page, "ならば 開いた後も違反が無い", async () => {
        await expectOutlined(page, server);
        expect(await violations(page)).toStrictEqual([]);
      });
    });
  });

  test.describe(`記事の「エディタで開く」（ハイコントラストの ${colorScheme}）`, () => {
    test.use({
      viewport: { width: 1280, height: 800 },
      contextOptions: { forcedColors: "active" },
      colorScheme,
    });

    test("面を開く前も後も、ボタンの境と文字が見えること", async ({ page }) => {
      await stubConnectedPlayground(page);
      await page.goto(ARTICLE);
      const server = page.getByTestId(SERVER);
      const expectVisible = async () => {
        await expect(server).toHaveCSS("border-top-style", "solid");
        await expect(server).toHaveCSS("border-top-width", "1px");
        await expect(server).toHaveCSS("border-top-color", await resolvedColor(page, "CanvasText"));
        const colors = await server.evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            text: style.color,
            fill: style.backgroundColor,
            border: style.borderTopColor,
          };
        });
        expect(colors.text).not.toBe(colors.fill);
        expect(colors.border).not.toBe(colors.fill);
      };
      await check(page, "ならば 開く前のボタンの境と文字が見える", expectVisible);
      await step(page, "もし 「エディタで開く」を押す", async () => {
        await server.click();
        await expect(playgroundEmbedFrame(page)).toBeVisible();
      });
      await check(page, "ならば 開いた後のボタンの境と文字が見える", expectVisible);
    });
  });
}
