import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  editorContent,
  editorHelpButton,
  helpPanel,
  erDrawing,
  erTableName,
  openDialog,
  paneFailure,
  paneFailureNotice,
  resultCell,
  sqlContent,
  sqlPageSize,
  tableName,
} from "../../../../../playground/e2e/tests/selectors/code-page";
import {
  connectRealPlayground,
  firstEmbedAsSql,
  playgroundFrame,
} from "../../fixtures/real-playground";
import { driveFakeRuntime } from "../../../../../playground/e2e/tests/fixtures/code-page";
import { barPane, codeOpen, paneBar } from "../../selectors/article-body";
import {
  frameCodeLines,
  frameHttpRows,
  frameMenu,
  frameMenuItem,
  frameNetworkTab,
  frameRoot,
  frameRun,
  frameSqlResultBody,
  frameSqlTopTab,
  frameTableNames,
  realFrame,
} from "../../selectors/real-frame";

const ARTICLE = "https://fukuemon.dev/articles/article-elements/playground-node/";
/** 末尾の中身とバーの間の空きの上限（px）。余白を二重に足すと、バーの高さ（約 70px）の分だけ超える */
const MAX_GAP_PX = 40;
const LINES = Array.from({ length: 120 }, (_, index) => `// ${index + 1}`).join("\n");

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const openPane = async (page: Page, baseURL: string, rewrite?: (html: string) => string) => {
  await connectRealPlayground(page, baseURL, rewrite);
  await page.goto(ARTICLE);
  await codeOpen(page).click();
};

/** 末尾まで送った target が、記事のバーの上にあり、離れすぎない */
const expectJustAboveBar = async (page: Page, target: Locator) => {
  await expect.poll(() => underBarAtEnd(page, target)).toBeLessThanOrEqual(0);
  await expect.poll(() => underBarAtEnd(page, target)).toBeGreaterThan(-MAX_GAP_PX);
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

  await expectJustAboveBar(page, last);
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
  await expectJustAboveBar(page, frameSqlResultBody(realFrame(page)));
});

test("対応しないブラウザの記事の枠で、プレビューの知らせはバーより上の範囲の中央に出て、ターミナルの知らせは末尾にバーの分の余白を足さない", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    Object.assign(window, { __fakeUnsupported: true });
  });
  await openPane(page, baseURL ?? "");
  const frame = realFrame(page);
  await expect(editorContent(frame)).toBeVisible();

  await barPane(page, "preview").click();
  const preview = paneFailure(frame, "プレビュー");
  await expect(preview).toBeVisible();
  await expectJustAboveBar(page, preview);
  await expect
    .poll(async () => {
      const [area, notice] = await Promise.all([
        preview.boundingBox(),
        paneFailureNotice(frame, "プレビュー").boundingBox(),
      ]);
      if (!area || !notice) return Number.POSITIVE_INFINITY;
      return Math.abs(area.y + area.height / 2 - (notice.y + notice.height / 2));
    })
    .toBeLessThan(10);

  await barPane(page, "terminal").click();
  const terminal = paneFailure(frame, "ターミナル");
  await expect(terminal).toBeVisible();
  await expect.poll(() => underBarAtEnd(page, terminal)).toBeLessThanOrEqual(0);
  await expect(terminal).toHaveCSS("padding-bottom", "0px");
});

test("記事の枠の SQL の結果で、Tab キーで移った「1 ページの行数」は、記事のバーの後ろに入らない", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "", firstEmbedAsSql);
  const content = sqlContent(realFrame(page));
  await expect(content).toBeVisible();
  await content.fill("select * from generate_series(1, 60) as n;");
  await content.press("ControlOrMeta+Enter");
  const target = sqlPageSize(realFrame(page));
  await expect.poll(() => underBarAtEnd(page, target)).toBeLessThanOrEqual(0);

  await target.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(target).not.toBeFocused();
  const bar = await paneBar(page).boundingBox();
  const box = await target.boundingBox();
  // constraint: 面の中に見えている要素へ移るときは、scroll-padding が無いとブラウザが送らないので、バーの後ろに置いてから移る
  const distance = (bar?.y ?? 0) + 8 - (box?.y ?? 0);
  await target.evaluate((element, px) => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) node.scrollTop -= px;
    }
  }, distance);
  await expect.poll(async () => (await target.boundingBox())?.y).toBeGreaterThan(bar?.y ?? 0);
  await page.keyboard.press("Tab");

  await expect(target).toBeFocused();
  await expect
    .poll(async () => {
      const [focused, covered] = await Promise.all([
        target.boundingBox(),
        paneBar(page).boundingBox(),
      ]);
      return focused && covered
        ? focused.y + focused.height - covered.y - 1
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(0);
});

test.describe("半分の段の低い記事の枠", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("ネットワークの一覧は、末尾まで送ると最後の行が記事のバーの上に出る", async ({
    page,
    baseURL,
  }) => {
    await openPane(page, baseURL ?? "");
    const frame = realFrame(page);
    await frameRun(frame).click();
    await barPane(page, "log").click();
    await frameNetworkTab(frame).click();
    const runtime = playgroundFrame(page);
    await runtime.waitForFunction("Boolean(window.__fakeRuntime?.emitHttp)");
    for (let id = 1; id <= 14; id += 1)
      await driveFakeRuntime(runtime, `emitHttp("/items/${id}", 1)`);
    await expect(frameHttpRows(frame)).toHaveCount(14);

    await expectJustAboveBar(page, frameHttpRows(frame).last());
  });

  test("SQL の切り替えのテーブルと ER 図は、末尾まで送ると記事のバーのすぐ上に出る", async ({
    page,
    baseURL,
  }) => {
    await openPane(page, baseURL ?? "", firstEmbedAsSql);
    const frame = realFrame(page);
    // constraint: 外部キーでつないで ER 図を縦に長くし、末尾まで送れるようにする
    await sqlContent(frame).fill(
      Array.from({ length: 12 }, (_, i) => {
        const parent = i === 0 ? "" : `, parent int references t${i - 1} (id)`;
        return `create table t${i} (id int primary key, name text${parent});`;
      }).join("\n"),
    );
    await sqlContent(frame).press("ControlOrMeta+Enter");

    await frameSqlTopTab(frame, "テーブル").click();
    await expect(tableName(frame, "t11")).toBeAttached();
    await expectJustAboveBar(page, frameTableNames(frame).last());

    await frameSqlTopTab(frame, "ER 図").click();
    await expect(erTableName(frame, "t11")).toBeAttached();
    await expectJustAboveBar(page, erDrawing(frame));
  });

  test("文字 200% の「…」は、末尾の項目まで送ると記事のバーより上に出る", async ({
    page,
    baseURL,
  }) => {
    await openPane(page, baseURL ?? "");
    const frame = realFrame(page);
    await expect(editorContent(frame)).toBeVisible();
    await playgroundFrame(page).addStyleTag({ content: "html { font-size: 200% }" });
    await frameMenu(frame).click();
    const last = frameMenuItem(frame, "licenses");

    await expect.poll(() => underBarAtEnd(page, last)).toBeLessThanOrEqual(0);
  });

  test("文字 200% の「?」の説明は、記事のバーより上で終わる", async ({ page, baseURL }) => {
    await openPane(page, baseURL ?? "");
    const frame = realFrame(page);
    await expect(editorContent(frame)).toBeVisible();
    await playgroundFrame(page).addStyleTag({ content: "html { font-size: 200% }" });
    const button = editorHelpButton(frame);
    await button.click();
    const panel = await helpPanel(frame, button);

    await expect(panel).toBeVisible();
    await expect
      .poll(async () => {
        const [box, bar] = await Promise.all([panel.boundingBox(), paneBar(page).boundingBox()]);
        return box && bar ? box.y + box.height - bar.y : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(0);
  });

  for (const font of ["100%", "200%"]) {
    test(`文字 ${font} の「キーの一覧」のダイアログは、記事のバーより上に収まる`, async ({
      page,
      baseURL,
    }) => {
      await openPane(page, baseURL ?? "");
      const frame = realFrame(page);
      await expect(editorContent(frame)).toBeVisible();
      await playgroundFrame(page).addStyleTag({ content: `html { font-size: ${font} }` });
      await frameMenu(frame).click();
      await frameMenuItem(frame, "shortcuts").click();

      await expect(openDialog(frame)).toBeVisible();
      await expect
        .poll(async () => {
          const [box, bar] = await Promise.all([
            openDialog(frame).boundingBox(),
            paneBar(page).boundingBox(),
          ]);
          return box && bar ? box.y + box.height - bar.y : Number.POSITIVE_INFINITY;
        })
        .toBeLessThanOrEqual(0);
    });
  }
});
