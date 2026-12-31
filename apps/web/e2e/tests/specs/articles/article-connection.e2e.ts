import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

import { check, step } from "@fukuemon/e2e/caption";
import {
  STUB_LOG_REASON,
  STUB_REASON,
  stubConnectedPlayground,
  stubPlayground,
} from "../../fixtures/stub-playground";
import { present } from "../../fixtures/present";
import {
  articlePane,
  barPane,
  barPaneIcon,
  barPaneLabel,
  barRun,
  barSave,
  codeBlocks,
  codeOpen,
  mainLastText,
  paneDismiss,
  paneReason,
  discardCancel,
  discardConfirm,
  discardDialog,
  embedReceivedMessages,
  frameCode,
  frameDismiss,
  frameReceived,
  mainIncludingHidden,
  paneBar,
  playgroundEmbedFrame,
  sectionSwitch,
  sheetGrab,
  sheetPane,
  sheetPaneSplit,
} from "../../selectors/article-body";
import { siteHeaderBar } from "../../selectors/site-header";

const SWITCH_TIMEOUT_MS = 5000;
/** 要素の位置の小数の誤差 */
const SUBPIXEL = 0.5;
const ARTICLE = "/articles/article-elements/playground-node/";
const PLAIN_ARTICLE = "/articles/article-elements/body-and-figure/";
const SERVER = "article-detail-playground-open-node-server";
const OAUTH = "article-detail-playground-open-oauth-code-flow";

const serverButton = (page: Page) => page.getByTestId(SERVER);

const frameUrls = (page: Page) => () =>
  page
    .frames()
    .map((frame) => frame.url())
    .join(" ");

/** 利用者のスクロールとして、次の節のコードを読んでいる位置まで送る */
const readOauthSection = (page: Page) =>
  page.getByTestId(OAUTH).evaluate((button) => button.scrollIntoView({ block: "start" }));

const THIRD = "article-detail-playground-open-third-code";

/** 公開の記事は教材が 2 つなので、3 つ目を足した HTML にする。CSP が style 属性を止めるので、間は改行で空ける */
function withThirdCode(html: string): string {
  const found =
    /(<div class="playground-embed"[^>]*oauth-code-flow[^>]*>.*?<\/div>).*?<\/noscript><\/div>/s.exec(
      html,
    );
  const [block, embed] = found ?? [];
  if (!block || !embed) throw new Error("2 つ目の埋め込みが無い");
  const gap = "<br>".repeat(60);
  const third = embed.replaceAll("oauth-code-flow", "third-code");
  return html.replace(block, () => `${block}${gap}${third}${gap}`);
}

const boot = async (page: Page) => {
  const frame = page.frames().find((candidate) => candidate.url().includes("play.fukuemon.dev"));
  await frame?.evaluate("window.stubBoot('ready')");
};

async function openConnected(page: Page) {
  await page.goto(ARTICLE);
  await page.getByTestId(SERVER).click();
  await expect(barPane(page, "terminal")).toBeVisible();
}

async function violations(page: Page) {
  // constraint: コードの枠は、横に収まらないと分かった後にキーボードの対象になるので、それを待ってから調べる
  await expect
    .poll(() =>
      codeBlocks(page).evaluateAll(
        (blocks) =>
          blocks.filter((b) => b.scrollWidth > b.clientWidth && !b.hasAttribute("tabindex")).length,
      ),
    )
    .toBe(0);
  return (await new AxeBuilder({ page }).analyze()).violations.map((violation) => violation.id);
}

test.describe("接続した記事の面（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("接続するとペインのボタンと「保存」「実行」が出て、押すと枠に伝わること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await check(page, "ならば 本文の上と面の下に分かれる", async () => {
      await expect(page.getByTestId(SERVER)).toBeInViewport();
      await expect(playgroundEmbedFrame(page)).toBeInViewport();
      await expect(frameReceived(page, "connect")).toContainText(['"controlsPanes":true']);
    });
    await step(page, "もし 「ターミナル」と「実行」と「保存」を押す", async () => {
      await barPane(page, "terminal").click();
      await barRun(page).click();
      await barSave(page).click();
    });
    await check(page, "ならば 枠が受け取る", async () => {
      await expect(barPane(page, "terminal")).toHaveAttribute("aria-pressed", "true");
      await expect(frameReceived(page, "show-pane")).toContainText([
        '"pane":"editor","focus":false',
        '"pane":"terminal","focus":true',
      ]);
      await expect(frameReceived(page, "run")).toHaveCount(1);
      await expect(frameReceived(page, "save")).toHaveCount(1);
    });
  });

  test("使えないペインは、理由が出て読み上げの説明になり、面の表示を変えないこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await step(page, "もし 「ログ」にフォーカスする", async () => {
      await barPane(page, "log").focus();
    });
    await check(page, "ならば 理由が読める", async () => {
      await expect(barPane(page, "log")).toHaveAttribute("aria-disabled", "true");
      await expect(barPane(page, "log")).toHaveAccessibleDescription(STUB_LOG_REASON);
      await expect(paneReason(page, STUB_LOG_REASON)).toBeVisible();
    });
    await barPane(page, "log").press("Enter");
    await expect(frameReceived(page, "show-pane")).toHaveCount(1);
  });

  test("起動の前は、読み進めると節のコードに替わること", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await step(page, "もし 次の節まで読み進める", async () => {
      await readOauthSection(page);
    });
    await check(page, "ならば 枠が節の教材を読み込み、ボタンは出ない", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(sectionSwitch(page)).toBeHidden();
    });
  });

  for (const state of ["ready", "failed"]) {
    test(`起動の段階が ${state} になった後は、読み進めてもコードを保ち、ボタンで切り替えること`, async ({
      page,
    }) => {
      await stubConnectedPlayground(page);
      await openConnected(page);
      const frame = page.frames().find((candidate) => candidate.url().includes("play.fukuemon"));
      await frame?.evaluate(`window.stubBoot('${state}')`);
      await step(page, "もし 次の節まで読み進める", async () => {
        await readOauthSection(page);
      });
      await check(page, "ならば ボタンが出て、コードは替わらない", async () => {
        await expect(sectionSwitch(page)).toHaveText("「oauth-code-flow」のコードへ");
        await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
      });
      await step(page, "もし ボタンを押す", async () => {
        await sectionSwitch(page).click();
      });
      await check(page, "ならば 保存してから節の教材を読み込む", async () => {
        await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
        await expect(sectionSwitch(page)).toBeHidden();
      });
    });
  }

  test("保存に失敗すると理由を出して確認し、破棄を選んだときだけ切り替えること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { switchAnswer: "confirm" });
    await openConnected(page);
    await boot(page);
    await barPane(page, "article").click();
    await page.getByTestId(OAUTH).click();
    await check(page, "ならば 理由が確認の説明になる", async () => {
      await expect(discardDialog(page)).toHaveAccessibleDescription(STUB_REASON);
    });
    await discardCancel(page).click();
    await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    await expect(page.getByTestId(OAUTH)).toBeFocused();
    await page.getByTestId(OAUTH).press("Enter");
    await discardConfirm(page).click();
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
  });

  test("枠が自分で確認を出したときは、切り替えず、確認も重ねないこと", async ({ page }) => {
    await stubConnectedPlayground(page, { switchAnswer: "blocked" });
    await openConnected(page);
    await boot(page);
    await barPane(page, "article").click();
    await page.getByTestId(OAUTH).click();
    await check(page, "ならば 面を開いて、教材は替わらない", async () => {
      await expect(articlePane(page)).toBeVisible();
      await expect(discardDialog(page)).toBeHidden();
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });
  });

  test("応答が 5 秒届かないときは、保存を確かめられない確認を出すこと", async ({ page }) => {
    await page.clock.install();
    await stubConnectedPlayground(page, { switchAnswer: "silent" });
    await openConnected(page);
    await boot(page);
    await barPane(page, "article").click();
    await page.getByTestId(OAUTH).click();
    await page.clock.fastForward(SWITCH_TIMEOUT_MS);
    await check(page, "ならば 確認が出る", async () => {
      await expect(discardDialog(page)).toContainText("保存できたかを確認できない");
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });
  });

  test("起動の前に保存を確かめられないときは、確認を出さずに自動の切り替えを止めること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { switchAnswer: "confirm" });
    await openConnected(page);
    await readOauthSection(page);
    await check(page, "ならば ボタンが出て、コードは替わらない", async () => {
      await expect(sectionSwitch(page)).toBeVisible();
      await expect(discardDialog(page)).toBeHidden();
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });
  });

  test("本文の保存のキーはブラウザに渡し、記事の操作にあるときは枠に保存を求めること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await barPane(page, "article").click();
    const prevented = () =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            addEventListener("keydown", (event) => resolve(event.defaultPrevented), { once: true });
            document.activeElement?.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "s",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
              }),
            );
          }),
      );
    await page
      .getByTestId("article-detail-body")
      .evaluate((body) => body.ownerDocument.body.focus());
    await check(page, "ならば 本文ではブラウザに渡す", async () => {
      expect(await prevented()).toBe(false);
      await expect(frameReceived(page, "save")).toHaveCount(0);
    });
    await codeOpen(page).focus();
    await page.keyboard.press("Control+s");
    await check(page, "ならば 「コード」のボタンでは枠へ送る", async () => {
      await expect(frameReceived(page, "save")).toHaveCount(1);
    });
    await codeOpen(page).click();
    await page.getByTestId("article-detail-sheet-height").focus();
    await page.keyboard.press("Control+s");
    await check(page, "ならば 面の帯でも枠へ送る", async () => {
      await expect(frameReceived(page, "save")).toHaveCount(2);
    });
  });

  test("読み進めても、「コード」のボタンの形と位置が変わらないこと", async ({ page }) => {
    await stubPlayground(page);
    await page.goto(ARTICLE);
    await expect(codeOpen(page)).toBeVisible();
    const before = present(await codeOpen(page).boundingBox());
    await step(page, "もし 下へ読み進める", async () => {
      await page.mouse.wheel(0, 600);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40);
    });
    await check(page, "ならば 形と位置が同じ", async () => {
      await expect(codeOpen(page)).toBeVisible();
      // constraint: 動きはスクロールの後の描画で始まるので、2 フレーム進めてから終わりを待つ
      await codeOpen(page).evaluate(async (button) => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await Promise.all(button.getAnimations({ subtree: true }).map((a) => a.finished));
      });
      expect(present(await codeOpen(page).boundingBox())).toStrictEqual(before);
    });
  });

  test("エディタでないペインを選んで閉じ、「コード」を押すと、エディタが出ること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await barPane(page, "terminal").click();
    await barPane(page, "article").click();
    await codeOpen(page).click();
    await check(page, "ならば エディタが出る", async () => {
      await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
      await expect(frameReceived(page, "show-pane").last()).toContainText('"pane":"editor"');
    });
  });

  test("起動した後は、別の節まで読んで「コード」を押しても、開いていた教材が開くこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await boot(page);
    await barPane(page, "article").click();
    await readOauthSection(page);
    await expect(sectionSwitch(page)).toBeVisible();
    await expect(codeOpen(page)).toHaveAccessibleName("コード node-server");
    await codeOpen(page).click();
    await check(page, "ならば 開いていた教材のまま", async () => {
      await expect(articlePane(page)).toBeVisible();
      await expect(frameReceived(page, "show-pane")).toHaveCount(2);
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });
  });

  test("面を閉じている間の「コードへ」は、「コード」のボタンに重ならず、押すと切り替わること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await boot(page);
    await barPane(page, "article").click();
    await readOauthSection(page);
    await check(page, "ならば 両方が重ならずに出る", async () => {
      await expect(sectionSwitch(page)).toBeVisible();
      const offer = await sectionSwitch(page).boundingBox();
      const button = await codeOpen(page).boundingBox();
      expect((offer?.y ?? Number.NaN) + (offer?.height ?? Number.NaN)).toBeLessThanOrEqual(
        button?.y ?? Number.NaN,
      );
    });
    await sectionSwitch(page).click();
    await check(page, "ならば 節の教材に切り替わる", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(articlePane(page)).toBeVisible();
    });
  });

  test("自動の切り替えが止まっている間は、「コード」で開いていた教材を開き、「コードへ」で切り替えられること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { switchAnswer: "confirm" });
    await openConnected(page);
    await barPane(page, "article").click();
    await readOauthSection(page);
    await expect(sectionSwitch(page)).toBeVisible();
    await codeOpen(page).click();
    await check(page, "ならば 開いていた教材が開く", async () => {
      await expect(articlePane(page)).toBeVisible();
      await expect(frameReceived(page, "show-pane")).toHaveCount(2);
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });
    await sectionSwitch(page).click();
    await discardConfirm(page).click();
    await check(page, "ならば 節の教材に切り替わる", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
    });
  });

  test("記事の末尾では、最後の行が「コード」のボタンに隠れないこと", async ({ page }) => {
    await stubPlayground(page);
    await page.goto(ARTICLE);
    await expect(codeOpen(page)).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await check(page, "ならば 最後の行はボタンより上にある", async () => {
      await expect(async () => {
        const last = await mainLastText(page).boundingBox();
        const button = await codeOpen(page).boundingBox();
        expect((last?.y ?? Number.NaN) + (last?.height ?? Number.NaN)).toBeLessThanOrEqual(
          button?.y ?? Number.NaN,
        );
      }).toPass();
    });
  });

  test("キーボードだけで、本文からコードを開き、書き換え、保存し、本文へ戻れること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).press("Enter");
    await expect(barSave(page)).toBeVisible();
    await frameCode(page).pressSequentially("const a = 1;");
    await barSave(page).press("Enter");
    await check(page, "ならば 枠が保存を受け取る", async () => {
      await expect(frameCode(page)).toHaveValue("const a = 1;");
      await expect(frameReceived(page, "save")).toHaveCount(1);
    });
    await barPane(page, "article").press("Enter");
    await check(page, "ならば 開いたボタンに戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(page.getByTestId(SERVER)).toBeFocused();
    });
  });

  for (const [how, leave] of [
    ["「コードの画面を閉じる」", (page: Page) => frameDismiss(page).press("Enter")],
    ["Esc", (page: Page) => page.keyboard.press("Escape")],
    ["ブラウザの「戻る」", async (page: Page) => void (await page.goBack())],
  ] as const) {
    test(`「コード」で開いて幅を広げ、${how}で閉じると、本文の「エディタで開く」に移ること`, async ({
      page,
    }) => {
      await stubConnectedPlayground(page, { placesClose: true });
      await page.goto(ARTICLE);
      await codeOpen(page).press("Enter");
      await expect(barPane(page, "terminal")).toBeVisible();
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(frameDismiss(page)).toBeVisible();
      await expect(paneDismiss(page)).toBeHidden();
      await sheetPaneSplit(page).focus();
      await step(page, `もし ${how}で閉じる`, async () => {
        await leave(page);
      });
      await check(page, "ならば 開いている教材の本文のボタンに移る", async () => {
        await expect(articlePane(page)).toBeHidden();
        await expect(page.getByTestId(SERVER)).toBeFocused();
      });
    });
  }

  test("幅を広げた後に教材が替わってから閉じると、替わった先の本文の「エディタで開く」に移ること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { placesClose: true });
    await page.goto(ARTICLE);
    await codeOpen(page).press("Enter");
    await expect(barPane(page, "terminal")).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await step(page, "もし 次の節まで読み進めて、面を閉じる", async () => {
      // constraint: 大きさを変えた後の最初のスクロールでは節を判定しないので、切り替わるまで送り直す
      await expect(async () => {
        await page.evaluate(() => scrollBy(0, -1));
        await readOauthSection(page);
        expect(frameUrls(page)()).toContain("oauth-code-flow");
      }).toPass();
      await frameDismiss(page).press("Enter");
    });
    await check(page, "ならば 切り替わった先の本文のボタンに移る", async () => {
      await expect(page.getByTestId(OAUTH)).toBeFocused();
    });
  });

  test("「エディタで開く」が画面の外にある位置で、幅を広げて閉じると、スクロールせずに移ること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { placesClose: true });
    await page.goto(ARTICLE);
    await codeOpen(page).press("Enter");
    await expect(barPane(page, "terminal")).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => scrollTo(0, 0));
    await expect(page.getByTestId(SERVER)).not.toBeInViewport();
    await frameDismiss(page).press("Enter");
    await check(page, "ならば 本文のボタンに移り、ページは動かない", async () => {
      await expect(page.getByTestId(SERVER)).toBeFocused();
      await expect(page.getByTestId(SERVER)).not.toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  });

  test("枠がコードに触れたと伝えると、面が全面になり、背後の本文を操作できないこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    const frame = page.frames().find((candidate) => candidate.url().includes("play.fukuemon"));
    await frame?.evaluate("window.stubSend({ type: 'expand' })");
    await check(page, "ならば 本文は inert になる", async () => {
      await expect(mainIncludingHidden(page)).toHaveAttribute("inert", "");
    });
  });

  test("拡大に当たる大きさの変更では、節のコードを替えず、操作が残ること", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await readOauthSection(page);
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
    await boot(page);
    await page.setViewportSize({ width: 320, height: 422 });
    await check(page, "ならば コードはそのままで、バーを操作できる", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(barPane(page, "editor")).toBeInViewport();
      await expect(barSave(page)).toBeInViewport();
      await expect(barRun(page)).toBeInViewport();
    });
    await step(page, "もし 「実行」を押し、記事に戻る", async () => {
      await barRun(page).click();
      // constraint: 低い横向きなので、面は全面で開いたままになる
      await expect(mainIncludingHidden(page)).toHaveAttribute("inert", "");
      await barPane(page, "article").click();
    });
    await check(page, "ならば 枠が実行を受け取り、本文に戻る", async () => {
      await expect(frameReceived(page, "run")).toHaveCount(1);
      await expect(articlePane(page)).toBeHidden();
      await expect(mainIncludingHidden(page)).not.toHaveAttribute("inert");
    });
  });

  test("本文の「エディタで開く」は、前に見ていたペインでなく、エディタを出すこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await step(page, "もし 「ターミナル」を見て記事に戻り、「エディタで開く」を押す", async () => {
      await barPane(page, "terminal").click();
      await barPane(page, "article").click();
      await page.getByTestId(SERVER).click();
    });
    await check(page, "ならば エディタが出る", async () => {
      await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
      await expect(frameReceived(page, "show-pane")).toContainText([
        '"pane":"editor","focus":false',
        '"pane":"terminal","focus":true',
        '"pane":"editor","focus":false',
      ]);
    });
  });

  test("切り替えの確認の間に枠が状態を送っても、別の教材の「エディタで開く」はエディタを出すこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { stateOnPrepare: true });
    await openConnected(page);
    await boot(page);
    await barPane(page, "terminal").click();
    await barPane(page, "article").click();
    await page.getByTestId(OAUTH).click();
    await check(page, "ならば 節の教材のエディタが出る", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
      await expect(frameReceived(page, "show-pane")).toContainText(['"pane":"editor"']);
    });
  });

  test("切り替えの応答が blocked で切り替えないときは、見ていたペインを変えないこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { switchAnswer: "blocked" });
    await openConnected(page);
    await boot(page);
    await barPane(page, "terminal").click();
    await barPane(page, "article").click();
    await page.getByTestId(OAUTH).click();
    await check(page, "ならば 「ターミナル」のまま", async () => {
      await expect(barPane(page, "terminal")).toHaveAttribute("aria-pressed", "true");
      await expect(frameReceived(page, "show-pane")).toHaveCount(2);
    });
  });

  for (const switchAnswer of ["confirm", "silent"] as const) {
    test(`面を閉じて ${switchAnswer} の確認を取り消すと、面を開かず、押したボタンに戻ること`, async ({
      page,
    }) => {
      await page.clock.install();
      await stubConnectedPlayground(page, { switchAnswer });
      await openConnected(page);
      await boot(page);
      await barPane(page, "article").click();
      // constraint: Safari はクリックでボタンにフォーカスを移さないので、フォーカスを移さない click で再現する
      await page.getByTestId(OAUTH).dispatchEvent("click");
      if (switchAnswer === "silent") await page.clock.fastForward(SWITCH_TIMEOUT_MS);
      await discardCancel(page).click();
      await check(page, "ならば 面は閉じたままで、押したボタンに戻る", async () => {
        await expect(articlePane(page)).toBeHidden();
        await expect(page.getByTestId(OAUTH)).toBeFocused();
        await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
      });
    });

    test(`面を開いて ${switchAnswer} の確認を取り消すと、開いたまま、押したボタンに戻ること`, async ({
      page,
    }) => {
      await page.clock.install();
      await stubConnectedPlayground(page, { switchAnswer });
      await openConnected(page);
      await boot(page);
      await barPane(page, "terminal").click();
      await page.getByTestId(OAUTH).click();
      if (switchAnswer === "silent") await page.clock.fastForward(SWITCH_TIMEOUT_MS);
      await discardCancel(page).click();
      await check(page, "ならば 面は開いたままで、押したボタンに戻る", async () => {
        await expect(page.getByTestId(OAUTH)).toBeFocused();
        await expect(articlePane(page)).toBeVisible();
      });
      await check(page, "ならば 「ターミナル」と教材は変わらない", async () => {
        await expect(barPane(page, "terminal")).toHaveAttribute("aria-pressed", "true");
        await expect(frameReceived(page, "show-pane")).toHaveCount(2);
        await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
      });
    });
  }

  test("「コードへ」の確認を取り消すと、押した「コードへ」に戻ること", async ({ page }) => {
    await stubConnectedPlayground(page, { switchAnswer: "confirm" });
    await openConnected(page);
    await boot(page);
    await readOauthSection(page);
    await sectionSwitch(page).click();
    await discardCancel(page).click();
    await check(page, "ならば 押したボタンに戻る", async () => {
      await expect(sectionSwitch(page)).toBeFocused();
    });
  });

  test("「コードへ」が消えてから確認を取り消すと、本文の「エディタで開く」に移ること", async ({
    page,
  }) => {
    await page.clock.install();
    await stubConnectedPlayground(page, { switchAnswer: "silent" });
    await openConnected(page);
    await boot(page);
    await barPane(page, "terminal").click();
    await readOauthSection(page);
    await sectionSwitch(page).click();
    await step(page, "もし 応答を待つ間に、開いている教材の節まで戻る", async () => {
      await page.getByTestId(SERVER).evaluate((button) => button.scrollIntoView({ block: "end" }));
      await expect(sectionSwitch(page)).toBeHidden();
    });
    const scrollY = await page.evaluate(() => window.scrollY);
    await page.clock.fastForward(SWITCH_TIMEOUT_MS);
    await discardCancel(page).click();
    await check(page, "ならば 本文のボタンに移り、ページは動かない", async () => {
      await expect(page.getByTestId(OAUTH)).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
    });
    await check(page, "ならば 面と教材は変わらない", async () => {
      await expect(articlePane(page)).toBeVisible();
      await expect(barPane(page, "terminal")).toHaveAttribute("aria-pressed", "true");
      await expect(frameReceived(page, "show-pane")).toHaveCount(2);
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });
  });

  test("「コードへ」が別の教材に替わってから確認を取り消すと、押したときの教材の本文のボタンに移ること", async ({
    page,
  }) => {
    await page.clock.install();
    await stubConnectedPlayground(page, { switchAnswer: "silent" });
    await page.route(`**${ARTICLE}`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: withThirdCode(await response.text()) });
    });
    await openConnected(page);
    await boot(page);
    await readOauthSection(page);
    await expect(sectionSwitch(page)).toHaveText("「oauth-code-flow」のコードへ");
    await sectionSwitch(page).click();
    await step(page, "もし 応答を待つ間に、3 つ目の教材の節まで読み進める", async () => {
      await page.getByTestId(THIRD).evaluate((button) => button.scrollIntoView({ block: "start" }));
      await expect(sectionSwitch(page)).toHaveText("「third-code」のコードへ");
    });
    const scrollY = await page.evaluate(() => window.scrollY);
    await page.clock.fastForward(SWITCH_TIMEOUT_MS);
    await discardCancel(page).click();
    await check(page, "ならば 押したときの教材の本文のボタンに移り、ページは動かない", async () => {
      await expect(page.getByTestId(OAUTH)).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
      await expect(codeOpen(page)).toHaveAttribute("aria-label", "コード node-server");
    });
  });

  test("応答を待つ間に全面にしてから確認を取り消すと、面の取っ手に移ること", async ({ page }) => {
    await page.clock.install();
    await stubConnectedPlayground(page, { switchAnswer: "silent" });
    await openConnected(page);
    await boot(page);
    await readOauthSection(page);
    await sectionSwitch(page).click();
    await step(page, "もし 応答を待つ間に、取っ手を押して全面にする", async () => {
      // constraint: Safari はクリックでボタンにフォーカスを移さない。移るとダイアログが取っ手に戻すので、移さない click で再現する
      await sheetGrab(page).dispatchEvent("click");
      await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
    });
    await page.clock.fastForward(SWITCH_TIMEOUT_MS);
    await discardCancel(page).click();
    await check(page, "ならば 取っ手に移り、面は全面のまま、教材は変わらない", async () => {
      await expect(sheetGrab(page)).toBeFocused();
      await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
      await expect(codeOpen(page)).toHaveAttribute("aria-label", "コード node-server");
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });
  });

  test("面を開いている間の切り替えのボタンは、取っ手に重ならないこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await boot(page);
    await readOauthSection(page);
    await expect(sectionSwitch(page)).toBeVisible();
    await check(page, "ならば ボタンは取っ手の上に出る", async () => {
      // constraint: 面の高さが遷移する間は位置が定まらないので、収まるまで測り直す
      await expect(async () => {
        expect((await sheetPane(page).boundingBox())?.y).toBeCloseTo(844 - 549, 0);
        const offer = await sectionSwitch(page).boundingBox();
        const grab = await sheetGrab(page).boundingBox();
        expect(offer).not.toBeNull();
        expect(grab).not.toBeNull();
        expect((offer?.y ?? Number.NaN) + (offer?.height ?? Number.NaN)).toBeLessThanOrEqual(
          grab?.y ?? Number.NaN,
        );
      }).toPass();
    });
  });

  test("バーの側から教材を切り替えたときは、前に見ていたペインが残ること", async ({ page }) => {
    await stubConnectedPlayground(page);
    await openConnected(page);
    await boot(page);
    await barPane(page, "terminal").click();
    await readOauthSection(page);
    await barPane(page, "article").click();
    await step(page, "もし 「oauth-code-flow」のコードへを押す", async () => {
      await sectionSwitch(page).click();
    });
    await check(page, "ならば 節の教材の「ターミナル」が出る", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(barPane(page, "terminal")).toHaveAttribute("aria-pressed", "true");
    });
  });

  for (const width of [320, 360, 390, 412, 430, 440]) {
    test(`幅 ${width} で、6 つのペインが画面とバーに収まり、44px 以上で重ならないこと`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await stubConnectedPlayground(page, { sql: true });
      await page.goto(ARTICLE);
      await page.getByTestId(SERVER).click();
      await expect(barPane(page, "sql")).toBeVisible();
      // constraint: 開く動きの途中は幅が定まらないので、収まるまで測り直す
      await expect(async () => {
        const bar = (await paneBar(page).boundingBox()) ?? { x: 0, width: 0 };
        let previousRight = Math.max(0, bar.x);
        const limit = Math.min(width, bar.x + bar.width);
        for (const pane of ["article", "editor", "log", "terminal", "preview", "sql"] as const) {
          const box = (await barPane(page, pane).boundingBox()) ?? {
            x: -1,
            width: 0,
            height: 0,
          };
          expect(box.width, pane).toBeGreaterThanOrEqual(44);
          expect(box.height, pane).toBeGreaterThanOrEqual(44);
          expect(box.x + SUBPIXEL, pane).toBeGreaterThanOrEqual(previousRight);
          expect(box.x + box.width, pane).toBeLessThanOrEqual(limit + SUBPIXEL);
          previousRight = box.x + box.width;
        }
      }).toPass();
    });
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`面を閉じた状態、半分、全面で、axe の違反が無いこと（${colorScheme}）`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await stubConnectedPlayground(page);
      await page.goto(ARTICLE);
      await expect(codeOpen(page)).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByTestId(SERVER).click();
      await expect(barSave(page)).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByTestId("article-detail-sheet-height").click();
      await expect(mainIncludingHidden(page)).toHaveAttribute("inert", "");
      expect(await violations(page)).toEqual([]);
    });
  }

  test("埋め込みの無い記事では、「コード」のボタンもバーも出さないこと", async ({ page }) => {
    await page.goto(PLAIN_ARTICLE);
    await expect(codeOpen(page)).toBeHidden();
    await expect(barPane(page, "article")).toBeHidden();
  });

  test("接続できないときは、面の開閉だけを出すこと", async ({ page }) => {
    await stubPlayground(page);
    await page.goto(ARTICLE);
    await codeOpen(page).click();
    await expect.poll(frameUrls(page)).toContain("node-server");
    await check(page, "ならば ペインと「保存」「実行」は出ない", async () => {
      await expect(barPane(page, "article")).toBeVisible();
      await expect(barPane(page, "editor")).toContainText("コード");
      for (const pane of ["preview", "log", "terminal", "sql"] as const) {
        await expect(barPane(page, pane)).toBeHidden();
      }
      await expect(barSave(page)).toBeHidden();
      await expect(barRun(page)).toBeHidden();
    });
    await barPane(page, "article").click();
    await check(page, "ならば 面が閉じ、「コード」のボタンに戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(codeOpen(page)).toBeVisible();
      await expect(barPane(page, "article")).toBeHidden();
    });
  });
});

test.describe("接続した記事の面（幅 1280）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("バーを出さず、枠のタブで操作する指定で接続し、axe の違反が無いこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await expect(codeOpen(page)).toBeHidden();
    await page.getByTestId(SERVER).click();
    await check(page, "ならば 枠に controlsPanes: false を送る", async () => {
      await expect(frameReceived(page, "connect")).toContainText(['"controlsPanes":false']);
      await expect(barSave(page)).toBeHidden();
      await expect(embedReceivedMessages(page).filter({ hasText: "show-pane" })).toHaveCount(0);
    });
    expect(await violations(page)).toEqual([]);
  });

  test("面を閉じて開き直しても、枠の中身が残り、フォーカスが開いたボタンに戻ること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await frameCode(page).fill("const a = 1;");
    await step(page, "もし 面を閉じる", async () => {
      await paneDismiss(page).click();
    });
    await check(page, "ならば 開いたボタンに戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(page.getByTestId(SERVER)).toBeFocused();
    });
    await page.getByTestId(SERVER).click();
    await check(page, "ならば 同じ中身のまま開く", async () => {
      await expect(frameCode(page)).toHaveValue("const a = 1;");
      await expect(frameReceived(page, "connect")).toHaveCount(1);
    });
  });

  test("触る端末では、閉じるボタンを 44px の範囲で押せること", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).tap();
    const close = paneDismiss(page);
    await expect(close).toBeVisible();
    const box = await close.boundingBox();
    await page.touchscreen.tap((box?.x ?? 0) - 8, (box?.y ?? 0) + 30);
    await expect(articlePane(page)).toBeHidden();
    await context.close();
  });

  test("幅が 48rem をまたぐと、接続し直すこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(frameReceived(page, "connect")).toHaveCount(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await check(page, "ならば controlsPanes: true を送る", async () => {
      await expect(frameReceived(page, "connect")).toContainText([
        '"controlsPanes":false',
        '"controlsPanes":true',
      ]);
    });
  });
});

test.describe("帯にボタンを出せる枠をつないだ記事（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("枠が出したと知らせると、バーの上の「保存」「実行」の段を外し、低くすると戻すこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { placesActions: true });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(barPane(page, "terminal")).toBeVisible();
    await expect(barSave(page)).toBeHidden();
    await expect(barRun(page)).toBeHidden();

    await page.setViewportSize({ width: 667, height: 375 });
    await expect(barSave(page)).toBeVisible();
    await expect(barRun(page)).toBeVisible();

    await page.setViewportSize({ width: 390, height: 664 });
    await expect(barSave(page)).toBeHidden();
  });
});

/** スタブの枠の中で、置き場の要求への応答を送る。添字は要求の順で、負は末尾から数える */
const answerPlacement = async (page: Page, index: number) => {
  const frame = page.frames().find((candidate) => candidate.url().includes("play.fukuemon.dev"));
  await frame?.evaluate(`window.stubPlaced(window.stubRequests.at(${index}))`);
};

const placementRequests = async (page: Page) => {
  const frame = page.frames().find((candidate) => candidate.url().includes("play.fukuemon.dev"));
  return Number(await frame?.evaluate("window.stubRequests.length"));
};

test.describe("帯の知らせを遅らせる枠をつないだ記事（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("最後の要求への応答が届くまで段を残し、古い番号の応答は捨てること", async ({ page }) => {
    await stubConnectedPlayground(page, { placesActions: "manual" });
    await openConnected(page);
    await expect.poll(() => placementRequests(page)).toBe(1);
    await expect(barSave(page)).toBeVisible();
    await answerPlacement(page, -1);
    await expect(barSave(page)).toBeHidden();

    await page.setViewportSize({ width: 667, height: 375 });
    await expect(barSave(page)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 664 });
    await expect.poll(() => placementRequests(page)).toBe(2);
    await expect(barSave(page)).toBeVisible();

    await answerPlacement(page, 0);
    // constraint: 古い応答が捨てられたことは、後の往復が届いた後に段が残ることで見る
    await barPane(page, "terminal").click();
    await expect(frameReceived(page, "show-pane").filter({ hasText: '"terminal"' })).toHaveCount(1);
    await expect(barSave(page)).toBeVisible();
    await expect(barRun(page)).toBeVisible();

    await answerPlacement(page, -1);
    await expect(barSave(page)).toBeHidden();
    await expect(barRun(page)).toBeHidden();
  });

  test("段を外すときに段の中にあったフォーカスは、選んでいるバーのボタンへ移り、保存のキーが枠に届くこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { placesActions: "manual" });
    await openConnected(page);
    await expect.poll(() => placementRequests(page)).toBe(1);
    await barSave(page).focus();
    await answerPlacement(page, -1);
    await expect(barSave(page)).toBeHidden();
    await expect(barPane(page, "editor")).toBeFocused();

    await page.keyboard.press("ControlOrMeta+s");
    await expect(frameReceived(page, "save")).toHaveCount(1);
  });
});

const BAR_PANES = [
  ["article", "記事"],
  ["editor", "エディタ"],
  ["log", "ログ"],
  ["terminal", "ターミナル"],
  ["preview", "プレビュー"],
  ["sql", "SQL"],
] as const;

/** ボタンの中で文字が、表示されて、ボタンの幅に収まっているか */
const labelFits = async (page: Page, pane: (typeof BAR_PANES)[number][0], name: string) => {
  const label = barPaneLabel(page, pane, name);
  await expect(label).toBeVisible();
  const [text, button] = [await label.boundingBox(), await barPane(page, pane).boundingBox()];
  expect(text && button && text.x >= button.x - SUBPIXEL).toBe(true);
  expect(text && button && text.x + text.width <= button.x + button.width + SUBPIXEL).toBe(true);
};

for (const [width, height] of [
  [320, 568],
  [390, 664],
] as const) {
  test.describe(`下のバーの印と字（幅 ${width}）`, () => {
    test.use({ viewport: { width, height } });

    test("6 つのペインが印と名前を切れずに並べ、どれも 44px 以上を持つこと", async ({ page }) => {
      await stubConnectedPlayground(page, { sql: true });
      await page.goto(ARTICLE);
      await page.getByTestId(SERVER).click();
      await expect(barPane(page, "sql")).toBeVisible();

      for (const [pane, name] of BAR_PANES) {
        const button = barPane(page, pane);
        await expect(barPaneIcon(page, pane)).toBeVisible();
        await expect(button).toBeInViewport({ ratio: 1 });
        await labelFits(page, pane, name);
        expect(
          await button.evaluate((element) => ({
            clipped: element.scrollWidth > element.clientWidth,
            wide: element.getBoundingClientRect().width >= 44,
            tall: element.getBoundingClientRect().height >= 44,
          })),
        ).toStrictEqual({ clipped: false, wide: true, tall: true });
      }
    });
  });
}

test.describe("下のバーの印と字の残り（幅 320）", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test("強制カラーでは、選んだ項目に境を出すこと", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await codeOpen(page).click();

    await expect(barPane(page, "editor")).toHaveCSS("border-top-width", "1px");
    await expect(barPane(page, "article")).toHaveCSS("border-top-width", "0px");
  });

  test("枠とつながる前は、「記事」と「コード」に印と名前を出すこと", async ({ page }) => {
    await stubPlayground(page);
    await page.goto(ARTICLE);
    await codeOpen(page).click();

    for (const [pane, name] of [
      ["article", "記事"],
      ["editor", "コード"],
    ] as const) {
      await expect(barPane(page, pane)).toContainText(name);
      await expect(barPaneIcon(page, pane)).toBeVisible();
      await expect(barPaneIcon(page, pane)).toHaveAttribute("aria-hidden", "true");
    }
  });
});

for (const width of [1280, 390]) {
  test.describe(`記事のウィンドウの高さの知らせ（幅 ${width}）`, () => {
    test.use({ viewport: { width, height: 500 } });

    test("接続の後と、500px の境目を越えたときに送ること", async ({ page }) => {
      await stubConnectedPlayground(page);
      await page.goto(ARTICLE);
      await page.getByTestId(SERVER).click();
      const received = frameReceived(page, "set-window-height");
      await expect(received).toContainText(['"low":false']);

      await page.setViewportSize({ width, height: 499 });
      await expect(received).toContainText(['"low":false', '"low":true']);
    });
  });
}

/** 接続を止めたスタブの枠で、応答を返す */
const releaseReady = async (page: Page, project = "oauth-code-flow") => {
  const frame = page.frames().find((candidate) => candidate.url().includes(project));
  await frame?.evaluate("window.stubReady()");
};

test.describe("接続し直しの間の「コード」（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** 1 つ目の教材でペインを選んで面を閉じ、2 つ目の節へ読み進めて、接続の前で止める */
  async function switchUnconnected(page: Page, pane: "terminal" | "preview") {
    await stubConnectedPlayground(page, { holdReady: true, focusEditor: true });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(frameReceived(page, "connect")).toHaveCount(1);
    await page.frames().at(-1)?.evaluate("window.stubReady()");
    await barPane(page, pane).click();
    await barPane(page, "article").click();
    await readOauthSection(page);
    await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
    await expect(frameReceived(page, "connect")).toHaveCount(1);
  }

  for (const pane of ["terminal", "preview"] as const) {
    test(`${pane} を選んで閉じ、接続の前に「コード」を押すと、接続の後にエディタへ移ること`, async ({
      page,
    }) => {
      await switchUnconnected(page, pane);
      await step(page, "もし 接続の前に「コード」を押す", async () => {
        await codeOpen(page).click();
        await releaseReady(page);
      });
      await check(page, "ならば エディタが出て、フォーカスがある", async () => {
        await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
        await expect(frameReceived(page, "show-pane")).toContainText([
          '"pane":"editor","focus":true',
        ]);
        await expect(frameCode(page)).toBeFocused();
      });
    });
  }

  test("切り替えの接続の後に「コード」を押すと、エディタへ移ること", async ({ page }) => {
    await switchUnconnected(page, "terminal");
    await releaseReady(page);
    await expect(frameReceived(page, "show-pane")).toHaveCount(1);
    await codeOpen(page).click();
    await check(page, "ならば エディタが出て、フォーカスがある", async () => {
      await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
      await expect(frameCode(page)).toBeFocused();
    });
  });

  test("接続の前に「コード」を押して面を閉じると、接続の後もフォーカスを移さないこと", async ({
    page,
  }) => {
    await switchUnconnected(page, "terminal");
    await codeOpen(page).click();
    await barPane(page, "article").click();
    await releaseReady(page);
    await check(page, "ならば 面は閉じたままで、枠にフォーカスが移らない", async () => {
      await expect(frameReceived(page, "show-pane")).toContainText([
        '"pane":"editor","focus":false',
      ]);
      await expect(articlePane(page)).toBeHidden();
      await expect(codeOpen(page)).toBeFocused();
    });
  });

  test("最初の枠を「コード」で作り、接続の前に面を閉じると、接続の後もフォーカスを移さないこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { holdReady: true, focusEditor: true });
    await page.goto(ARTICLE);
    await codeOpen(page).click();
    await expect(frameReceived(page, "connect")).toHaveCount(1);
    await barPane(page, "article").click();
    await releaseReady(page, "node-server");
    await check(page, "ならば 面は閉じたままで、枠にフォーカスが移らない", async () => {
      await expect(frameReceived(page, "show-pane")).toContainText([
        '"pane":"editor","focus":false',
      ]);
      await expect(articlePane(page)).toBeHidden();
      await expect(codeOpen(page)).toBeFocused();
    });
  });

  test("枠と接続できないまま閉じて「コード」を押しても、枠のペインを指定しないこと", async ({
    page,
  }) => {
    await switchUnconnected(page, "terminal");
    await codeOpen(page).click();
    await barPane(page, "article").click();
    await codeOpen(page).click();
    await check(page, "ならば 面が開き、枠のタブは変えない", async () => {
      await expect(articlePane(page)).toBeVisible();
      await expect(frameReceived(page, "show-pane")).toHaveCount(0);
    });
  });
});

/** 記事のヘッダーの帯の、上端と高さ */
const headerBand = (page: Page) =>
  siteHeaderBar(page).evaluate((bar) => {
    const { top, height } = bar.getBoundingClientRect();
    return { top, height };
  });

test.describe("接続した記事の面の「✕」（幅 1470）", () => {
  test.use({ viewport: { width: 1470, height: 803 } });

  test("枠が「✕」を出すと記事の「✕」が消え、枠で押すと閉じて、開いたボタンに戻ること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { placesClose: true });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).press("Enter");
    await check(page, "ならば 「✕」は枠の中の 1 つだけ", async () => {
      await expect(frameDismiss(page)).toBeVisible();
      await expect(paneDismiss(page)).toBeHidden();
    });
    await frameDismiss(page).press("Enter");
    await check(page, "ならば 面が閉じ、枠は残り、開いたボタンに戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(page.getByTestId(SERVER)).toBeFocused();
      await expect(playgroundEmbedFrame(page)).toHaveCount(1);
    });
    await page.getByTestId(SERVER).press("Enter");
    await expect(frameDismiss(page)).toBeVisible();
    await expect(paneDismiss(page)).toBeHidden();
  });

  test("「✕」を知らない枠では、記事の「✕」が出たままで、押すと閉じること", async ({ page }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(frameReceived(page, "place-close")).toHaveCount(1);
    await expect(paneDismiss(page)).toBeVisible();
    await paneDismiss(page).click();
    await expect(articlePane(page)).toBeHidden();
  });

  test("`ready` が届かない枠には「✕」を求めず、記事の「✕」が出たままで、押すと閉じること", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { holdReady: true, placesClose: true });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    // constraint: set-window-height は接続の要求の最後に届くので、これより前に置き場の要求は送り終わっている
    await expect(frameReceived(page, "set-window-height")).toHaveCount(1);
    await expect(frameReceived(page, "place-close")).toHaveCount(0);
    await expect(frameDismiss(page)).toBeHidden();
    await expect(paneDismiss(page)).toBeVisible();
    await paneDismiss(page).click();
    await expect(articlePane(page)).toBeHidden();
  });

  for (const placesClose of [true, "manual"] as const) {
    const when = placesClose === true ? "置いたと知らせた後" : "置いたと知らせる前";
    test(`枠が「✕」を${when}に教材を替えると、応答の前に枠の「✕」を消させ、次の接続まで記事の「✕」が出ること`, async ({
      page,
    }) => {
      await stubConnectedPlayground(page, { holdReady: true, placesClose });
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        (url) => url.href.includes("oauth-code-flow"),
        async (route) => {
          await gate;
          await route.fallback();
        },
      );
      await page.goto(ARTICLE);
      await page.getByTestId(SERVER).click();
      await expect(frameReceived(page, "set-window-height")).toHaveCount(1);
      await releaseReady(page, "node-server");
      await expect(frameDismiss(page)).toBeVisible();

      await step(page, "もし 別の教材に替える", async () => {
        await page.getByTestId(OAUTH).click();
      });
      await check(page, "ならば 前の枠の「✕」が消え、記事の「✕」が出る", async () => {
        await expect(frameReceived(page, "place-close")).toContainText([
          '"inFrame":true',
          '"inFrame":false',
        ]);
        await expect(frameDismiss(page)).toBeHidden();
        await expect(paneDismiss(page)).toBeVisible();
      });

      release();
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(frameReceived(page, "set-window-height")).toHaveCount(1);
      await expect(frameDismiss(page)).toBeHidden();
      await expect(paneDismiss(page)).toBeVisible();
    });
  }

  test("幅を広い、狭い、広いの順に替えると、広い幅では枠の「✕」だけが出て、狭い幅ではどちらも出ないこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { placesClose: true });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(frameDismiss(page)).toBeVisible();
    await expect(paneDismiss(page)).toBeHidden();

    await page.setViewportSize({ width: 390, height: 803 });
    await expect(frameReceived(page, "connect")).toHaveCount(2);
    await expect(frameReceived(page, "set-window-height")).toHaveCount(2);
    await expect(articlePane(page)).toBeVisible();
    await expect(frameDismiss(page)).toBeHidden();
    await expect(paneDismiss(page)).toBeHidden();

    await page.setViewportSize({ width: 1470, height: 803 });
    await expect(frameDismiss(page)).toBeVisible();
    await expect(paneDismiss(page)).toBeHidden();
  });

  test("表示中と違う教材の `close-pane` で面が閉じず、`close-placed` で記事の「✕」が消えないこと", async ({
    page,
  }) => {
    await stubConnectedPlayground(page, { placesClose: "manual" });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(frameReceived(page, "place-close")).toHaveCount(1);
    await expect(paneDismiss(page)).toBeVisible();

    // constraint: 受け口は登録の順に呼ばれるので、後から足したここに届いた時点で、記事は処理を終えている
    await page.evaluate(() => {
      addEventListener("message", ({ data }: MessageEvent<{ type: string }>) => {
        document.body.dataset["received"] =
          `${document.body.dataset["received"] ?? ""} ${data.type}`;
      });
    });
    await page
      .frames()
      .find((frame) => frame.url().includes("play.fukuemon.dev"))
      ?.evaluate(
        'for (const type of ["close-placed", "close-pane"]) window.stubSend({ type, project: "article-elements/other" })',
      );
    await expect
      .poll(() => page.evaluate(() => document.body.dataset["received"]))
      .toContain("close-placed close-pane");
    // constraint: 閉じた面は動きの間は見えたままなので、閉じたときにすぐ外れる属性で確かめる
    expect(
      await page.evaluate(() => document.documentElement.hasAttribute("data-article-pane")),
    ).toBe(true);
    await expect(paneDismiss(page)).toBeVisible();
  });

  for (const [from, focused, moved] of [
    ["記事の「✕」", paneDismiss, playgroundEmbedFrame],
    ["本文の「エディタで開く」", serverButton, serverButton],
  ] as const) {
    test(`${from}にフォーカスがあるまま枠の「✕」に替わると、フォーカスが決まった先にあること`, async ({
      page,
    }) => {
      await stubConnectedPlayground(page, { holdReady: true, placesClose: true });
      await page.goto(ARTICLE);
      await page.getByTestId(SERVER).click();
      await expect(frameReceived(page, "set-window-height")).toHaveCount(1);
      await focused(page).focus();
      await expect(focused(page)).toBeFocused();
      await step(page, "もし 枠と接続する", async () => {
        await releaseReady(page, "node-server");
      });
      await check(page, "ならば 枠の「✕」に替わり、フォーカスが決まった先にある", async () => {
        await expect(frameDismiss(page)).toBeVisible();
        await expect(paneDismiss(page)).toBeHidden();
        await expect(moved(page)).toBeFocused();
      });
    });
  }

  test("面を開いている間は帯が行の高さになり、閉じると戻ること", async ({ page }) => {
    await stubConnectedPlayground(page, { placesClose: true });
    await page.goto(ARTICLE);
    const closed = await headerBand(page);
    await page.getByTestId(SERVER).press("Enter");
    for (const [size, expected] of [
      [
        { width: 1470, height: 803 },
        { top: 12, height: 54 },
      ],
      [
        { width: 1280, height: 500 },
        { top: 12, height: 48 },
      ],
      [
        { width: 1600, height: 500 },
        { top: 12, height: 56 },
      ],
      [
        { width: 1600, height: 524 },
        { top: 12, height: 54 },
      ],
    ] as const) {
      await page.setViewportSize(size);
      await expect.poll(() => headerBand(page)).toStrictEqual(expected);
    }
    await frameDismiss(page).press("Enter");
    await expect.poll(() => headerBand(page)).toStrictEqual(closed);
  });
});
