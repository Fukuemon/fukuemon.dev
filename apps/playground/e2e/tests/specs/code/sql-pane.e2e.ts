import AxeBuilder from "@axe-core/playwright";
import { expect, type FrameLocator, type Locator, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openNodeDatabasePage, openProjectFrame } from "../../fixtures/connected";
import { closeKeyboard, expectLineInView, openKeyboard } from "../../fixtures/keyboard";
import { waitForSql } from "../../fixtures/sql-wait";
import {
  anyTab,
  articleFrameElement,
  editorContent,
  editorHelpButton,
  helpPanel,
  keyBarButton,
  keyBarClose,
  namedTabList,
  paneTab,
  panelTab,
  saveButton,
  sqlActiveLine,
  sqlContent,
  sqlHelpButton,
  sqlInputBody,
  sqlLines,
  sqlRegion,
  sqlResult,
  sqlResultTable,
  sqlRunButton,
  sqlRunRow,
  sqlScroller,
  sqlSwitchSelectedTab,
  sqlSwitchTabList,
  sqlSwitchTabs,
  sqlTextbox,
} from "../../selectors/code-page";
import { openCode } from "./steps";

type Scope = Page | FrameLocator;

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

/** DB を使う Node の教材を単独の画面で開き、SQL のペインを出す */
async function openStandalone(page: Page) {
  await fakeRuntimeBackend(page);
  await openNodeDatabasePage(page);
  await expect(editorContent(page)).toBeVisible();
  const wide =
    (page.viewportSize()?.width ?? 0) >= 768 && (page.viewportSize()?.height ?? 0) >= 500;
  await (wide ? panelTab(page, "SQL") : paneTab(page, "SQL")).click();
  await waitForSql(sqlContent(page));
}

/** DB を使う Node の教材を記事の枠で開き、SQL のペインを出す。connect が undefined のときは接続しない */
async function openFrame(
  page: Page,
  baseURL: string,
  connect: { controlsPanes: boolean } | undefined,
) {
  await fakeRuntimeBackend(page);
  const article = await openProjectFrame(page, baseURL, "node-db");
  const { frame, send } = article;
  await expect(editorContent(frame)).toBeVisible();
  if (connect) {
    await send({ type: "connect", version: 1, ...connect });
    await expect
      .poll(async () => (await article.received()).map((message) => message.type))
      .toContain("ready");
  }
  if (connect?.controlsPanes) {
    await send({ type: "show-pane", version: 1, pane: "sql", focus: false });
  } else {
    const narrow = (page.viewportSize()?.width ?? 0) < 768;
    await (narrow && !connect ? paneTab(frame, "SQL") : panelTab(frame, "SQL")).click();
  }
  await waitForSql(sqlContent(frame));
  return article;
}

/** 「?」が行の右端にあり、「SQL を実行」と重ならない */
async function expectHelpAtRowEnd(scope: Scope) {
  await expect(async () => {
    const row = await boxOf(sqlRunRow(scope));
    const help = await boxOf(sqlHelpButton(scope));
    const run = await boxOf(sqlRunButton(scope));
    expect(help.x + help.width).toBeCloseTo(row.x + row.width, 0);
    expect(help.x).toBeGreaterThanOrEqual(run.x + run.width);
    expect(help.y + help.height / 2).toBeCloseTo(run.y + run.height / 2, 0);
  }).toPass();
}

/** 「query.sql」の段が無く、入力欄が height の高さで、「?」が行の右端にある */
async function expectBandless(scope: Scope, height: number) {
  await expect(anyTab(scope, "query.sql")).toHaveCount(0);
  await expect(namedTabList(sqlRegion(scope), "開いたファイル")).toHaveCount(0);
  await expect(async () => {
    expect((await boxOf(sqlInputBody(scope))).height).toBeCloseTo(height, 0);
  }).toPass();
  await expectHelpAtRowEnd(scope);
}

/** 要素の中心を押すと、その要素の中に当たる */
async function expectCenterHit(target: Locator) {
  await expect(target).toBeVisible();
  const hit = await target.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const [x, y] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
    return element.contains(document.elementFromPoint(x, y));
  });
  expect(hit).toBe(true);
}

/** 押して開いた説明が、ボタンの上に出て、全文が切れずに見える */
async function expectHelpOpensAbove(scope: Scope) {
  const button = sqlHelpButton(scope);
  await button.click();
  const panel = await helpPanel(scope, button);
  await expect(panel).toBeVisible();
  await expect(async () => {
    const panelBox = await boxOf(panel);
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual((await boxOf(button)).y);
    // constraint: 親の overflow で切れた部分と、ほかの要素が重なった部分は、座標の先の要素が説明にならない
    const hidden = await panel.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const points = [rect.left + 3, rect.right - 3].flatMap((x) =>
        [rect.top + 3, rect.top + rect.height / 2, rect.bottom - 3].map((y) => [x, y] as const),
      );
      return points.filter(([x, y]) => !element.contains(document.elementFromPoint(x, y))).length;
    });
    expect(hidden).toBe(0);
    expect(await panel.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(
      true,
    );
  }).toPass();
  await button.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(button).toBeFocused();
}

for (const [name, width, height, touch, inputHeight] of [
  ["PC の単独の画面", 1280, 800, false, 127],
  ["幅 390px のスマホ", 390, 664, true, 115],
  ["幅 320px のスマホ", 320, 568, true, 115],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("段が無く、「?」が行の右端にあり、説明が上に開くこと", async ({ page }) => {
      await openStandalone(page);
      await expectBandless(page, inputHeight);
      await expectHelpOpensAbove(page);
      const panel = await openHelp(page, sqlHelpButton(page));
      expect((await boxOf(panel)).width).toBe(288);
    });
  });
}

for (const [name, width, height, connect] of [
  ["記事と接続した、タブで切り替える枠", 390, 700, { controlsPanes: true }],
  ["記事と接続した、上下に並べる枠", 700, 800, { controlsPanes: false }],
  ["記事と接続できない、幅 768px 以上の枠", 900, 700, undefined],
  ["記事と接続できない、幅 768px 未満の枠", 390, 700, undefined],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    test("段が無く、「?」が行の右端にあり、説明が上に開くこと", async ({ page, baseURL }) => {
      const { frame } = await openFrame(page, baseURL ?? "", connect);
      await expectBandless(frame, 127);
      await expectHelpOpensAbove(frame);
    });
  });
}

test.describe("触る端末の高さ 500px 未満の画面", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("入力していないときは 83px で 3 行が見え、入力中はキーの列の上までの 118px で「?」を隠してカーソルの行が出ること", async ({
    page,
  }) => {
    await openStandalone(page);
    await sqlContent(page).fill("select 1,\n2,\n3;");
    await sqlContent(page).blur();
    await expectBandless(page, 83);
    await expect(sqlLines(page)).toHaveCount(3);
    for (const line of await sqlLines(page).all()) {
      await expectLineInView(line, sqlScroller(page), { top: 0, bottom: 390 });
    }
    await expectHelpOpensAbove(page);

    await sqlContent(page).click();
    await openKeyboard(page, 170);
    await expect(async () => {
      expect((await boxOf(sqlInputBody(page))).height).toBeCloseTo(118, 0);
    }).toPass();
    await expect(sqlHelpButton(page)).toHaveCount(0);
    await expectLineInView(sqlActiveLine(page), sqlScroller(page), { top: 0, bottom: 220 });
    await expectCenterHit(keyBarClose(page));
    await keyBarClose(page).click();
    await expect(sqlContent(page)).not.toBeFocused();
    await closeKeyboard(page);
    await expect(keyBarClose(page)).toBeHidden();
    await expect(sqlHelpButton(page)).toBeVisible();
  });

  test("説明を開いたまま入力を始めると、説明が残らないこと", async ({ page }) => {
    await openStandalone(page);
    const button = sqlHelpButton(page);
    await button.click();
    const panel = await helpPanel(page, button);
    await expect(panel).toBeVisible();
    await sqlContent(page).click();
    await openKeyboard(page, 170);
    await expect(button).toHaveCount(0);
    await expect(panel).toHaveCount(0);
  });
});

test.describe("触る端末の縦向きの入力中", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("「?」が出たままであること", async ({ page }) => {
    await openStandalone(page);
    await sqlContent(page).click();
    await openKeyboard(page, 300);
    await expect(keyBarClose(page)).toBeVisible();
    await expect(sqlHelpButton(page)).toBeVisible();
  });

  test("高さが足りるときは、入力欄が 115px のままであること", async ({ page }) => {
    await openStandalone(page);
    await sqlContent(page).click();
    await openKeyboard(page, 300);
    await expect(keyBarClose(page)).toBeVisible();
    await expect(async () => {
      expect((await boxOf(sqlInputBody(page))).height).toBeCloseTo(115, 0);
    }).toPass();
  });
});

test.describe("触る端末の縦向きの入力中で、高さが足りない画面", () => {
  test.use({ viewport: { width: 320, height: 520 }, hasTouch: true, isMobile: true });

  test("入力欄が縮み、「?」、「SQL を実行」、「キーボードを閉じる」を押せること", async ({
    page,
  }) => {
    await openStandalone(page);
    await sqlContent(page).click();
    await openKeyboard(page, 300);
    for (const control of [sqlHelpButton(page), sqlRunButton(page), keyBarClose(page)]) {
      await expectCenterHit(control);
    }
    const { height } = await boxOf(sqlInputBody(page));
    expect(height).toBeGreaterThanOrEqual(48);
    expect(height).toBeLessThan(115);
    await expectLineInView(sqlActiveLine(page), sqlScroller(page), { top: 0, bottom: 220 });
  });
});

/** 画面の描き直しを待って、要素が見えるかを 10 コマ続けて読む */
const sampleVisibility = (target: Locator) =>
  target.evaluate(
    (element) =>
      new Promise<boolean[]>((resolve) => {
        const seen: boolean[] = [];
        const sample = () => {
          seen.push(getComputedStyle(element).visibility === "visible");
          if (seen.length < 10) requestAnimationFrame(sample);
          else resolve(seen);
        };
        requestAnimationFrame(() => requestAnimationFrame(sample));
      }),
  );

const keyBarRunButton = (page: Page) =>
  keyBarButton(page.getByTestId("playground-code-key-bar"), "実行");

/** 文字を font にして SQL を 1 行書き、高さ keyboard のキーボードを出す */
async function typeWithKeyboard(page: Page, font: number, keyboard: number) {
  await openStandalone(page);
  await page.evaluate((px) => {
    document.documentElement.style.fontSize = `${px}px`;
  }, font);
  await sqlContent(page).fill("select 889 as n;");
  await openKeyboard(page, keyboard);
  await expect(keyBarClose(page)).toBeVisible();
}

/** キーボードを閉じると行が戻り、「SQL を実行」で実行でき、「?」で説明が開く */
async function expectRowBackAfterClose(page: Page) {
  // constraint: 文字 32px の幅の狭い画面は「キーボードを閉じる」が右の外に出るので、フォーカスを外して閉じる
  await sqlContent(page).blur();
  await closeKeyboard(page);
  await expect(keyBarClose(page)).toBeHidden();
  await sqlRunButton(page).click();
  await waitForSql(sqlResultTable(page));
  const panel = await openHelp(page, sqlHelpButton(page));
  await expect(panel).toBeVisible();
}

for (const [width, height, keyboard, font, tabsHidden] of [
  [320, 520, 300, 24, false],
  [320, 520, 300, 32, true],
  [375, 568, 300, 32, false],
  [390, 490, 260, 16, false],
  [390, 450, 200, 16, false],
  [390, 400, 200, 16, false],
] as const) {
  test.describe(`触る端末の ${width}×${height}px、キーボード ${keyboard}px、文字 ${font}px`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test(`入力中は「SQL を実行」の行を隠し、タブの帯は${tabsHidden ? "隠し" : "出し"}、打っている行が見え、閉じると戻ること`, async ({
      page,
    }) => {
      await typeWithKeyboard(page, font, keyboard);
      await expect(sqlRunButton(page)).toBeHidden();
      await expect(sqlHelpButton(page)).toBeHidden();
      await expect(sqlTextbox(page)).toHaveAccessibleDescription(/Esc の後の Tab/);
      await expectCenterHit(keyBarRunButton(page));
      await expect(sqlSwitchTabs(page)).toBeVisible({ visible: !tabsHidden });
      await expectLineInView(sqlActiveLine(page), sqlScroller(page), {
        top: 0,
        bottom: (await boxOf(page.getByTestId("playground-code-key-bar"))).y,
      });
      await expectRowBackAfterClose(page);
      await expect(sqlSwitchTabs(page)).toBeVisible();
    });
  });
}

for (const [width, height] of [
  [320, 520],
  [375, 568],
] as const) {
  for (const font of [24, 32]) {
    test.describe(`「SQL を実行」の文字の幅が広い端末の ${width}×${height}px、文字 ${font}px`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("実行の前と後のどちらでも、「SQL を実行」と「?」を押せること", async ({ page }) => {
        await openWithFont(page, font);
        // constraint: ボタンの文字の幅は OS のフォントで変わるので、Linux の幅（文字 32px で 193.4px）に固定する
        await sqlRunButton(page).evaluate((button) => {
          button.style.minInlineSize = "6.05rem";
        });
        await sqlContent(page).fill("select 889 as n;");
        await sqlContent(page).blur();
        await expectCenterHit(sqlRunButton(page));
        await expectCenterHit(sqlHelpButton(page));

        await sqlRunButton(page).click();
        await waitForSql(sqlResultTable(page));
        await expectCenterHit(sqlRunButton(page));
        await expectCenterHit(sqlHelpButton(page));
        await openHelp(page, sqlHelpButton(page));
      });
    });
  }
}

/**
 * キーボード keyboard px の表示を測り、行と帯が切り替わる高さの前後 12px の範囲を返す。重なる範囲は 1 つにする。
 */
async function switchingRanges(page: Page, keyboard: number) {
  const tabList = await sqlSwitchTabList(page).elementHandle();
  const measured = { start: keyboard, tabs: tabList };
  const edges = await sqlRunButton(page).evaluate((button, { start, tabs }) => {
    let pane = button.parentElement;
    while (pane && !pane.firstElementChild?.querySelector(".cm-scroller"))
      pane = pane.parentElement;
    const editor = pane?.firstElementChild;
    const body = pane?.lastElementChild;
    const row = body?.firstElementChild;
    const scroller = editor?.querySelector(".cm-scroller");
    const content = scroller?.querySelector(".cm-content");
    const line = content?.querySelector(".cm-line");
    if (!pane || !editor || !body || !(row instanceof HTMLElement) || !scroller) {
      throw new Error("入力欄と実行の行を持つペインが無い");
    }
    if (!content || !line) throw new Error("入力欄の行が無い");
    const px = (element: Element, name: string) =>
      Number.parseFloat(getComputedStyle(element).getPropertyValue(name));
    // constraint: useTypingFit の judgeHidden と同じ規則で測り、行と帯を隠していても境目を変えない
    const { flexShrink, minHeight } = getComputedStyle(editor);
    const editorHeight =
      flexShrink === "0" && editor instanceof HTMLElement
        ? editor.offsetHeight
        : Number.parseFloat(minHeight.replace("min(", ""));
    const tabsHeight =
      tabs && getComputedStyle(tabs).position === "absolute"
        ? tabs.getBoundingClientRect().height
        : 0;
    const { height: paneHeight, top } = pane.getBoundingClientRect();
    const height = Math.round(paneHeight - tabsHeight);
    const rowNeeds = editorHeight + px(body, "padding-top") + row.offsetHeight;
    const lineNeeds =
      scroller.getBoundingClientRect().top -
      top +
      px(content, "padding-top") +
      px(line, "line-height");
    return [start + height - rowNeeds, start + height - lineNeeds];
  }, measured);
  const ranges: [number, number][] = [];
  for (const edge of [...edges].sort((a, b) => a - b)) {
    const [from, to] = [Math.floor(edge - 12), Math.ceil(edge + 12)];
    const last = ranges.at(-1);
    if (last && from <= last[1]) last[1] = to;
    else ranges.push([from, to]);
  }
  // constraint: キーボードが 120px 以下の間は入力中にならず、行も帯も隠れない
  expect(
    ranges[0]?.[0],
    `範囲の始まりが 120px 以下で、入力中にならない（測った境目 ${edges.join(", ")}px）`,
  ).toBeGreaterThan(120);
  return ranges;
}

test.describe("入力欄の高さの下限", () => {
  test.use({ viewport: { width: 320, height: 520 }, hasTouch: true, isMobile: true });

  test("320×520px、キーボード 325px で、入力欄が 48px で止まり、行が出ていること", async ({
    page,
  }) => {
    await typeWithKeyboard(page, 16, 325);
    await expect(async () => {
      expect((await boxOf(sqlInputBody(page))).height).toBeCloseTo(48, 0);
    }).toPass();
    await expectCenterHit(sqlRunButton(page));
  });

  // constraint: 320×520px の文字 32px は、「?」が折り返すと行の境目が入力中にならない高さになるので、画面を高くする
  for (const [font, height] of [
    [16, 520],
    [32, 620],
  ] as const) {
    test(`文字 ${font}px でキーボードの高さを 1px ずつ変えると、行と帯の出し隠しが 1 回ずつ切り替わること`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height });
      await typeWithKeyboard(page, font, font === 16 ? 320 : 200);
      // constraint: 文字 32px は行と帯の高さがフォントで変わるので、測った値から範囲を決める
      const ranges = font === 16 ? [[320, 385] as const] : await switchingRanges(page, 200);
      const row: boolean[] = [];
      const tabs: boolean[] = [];
      for (const [from, to] of ranges) {
        for (let keyboard: number = from; keyboard <= to; keyboard++) {
          await openKeyboard(page, keyboard);
          for (const [seen, target] of [
            [row, sqlRunButton(page)],
            [tabs, sqlSwitchTabList(page)],
          ] as const) {
            const samples = await sampleVisibility(target);
            expect(new Set(samples).size, `キーボード ${keyboard}px`).toBe(1);
            seen.push(samples[0] ?? false);
          }
        }
      }
      // constraint: 文字 16px の帯は、この画面の高さでは隠れない
      for (const seen of font === 16 ? [row] : [row, tabs]) {
        expect(seen[0]).toBe(true);
        expect(seen.at(-1)).toBe(false);
        expect(seen.filter((value, i) => i > 0 && value !== seen[i - 1])).toHaveLength(1);
      }
      if (font === 16) expect(tabs).not.toContain(false);
    });
  }
});

/** 行の全体がキーの列より上に見え、上端、中ほど、下端の座標の先がその行である */
async function expectLineReadable(page: Page, line: Locator) {
  await expectLineInView(line, sqlScroller(page), {
    top: 0,
    bottom: (await boxOf(page.getByTestId("playground-code-key-bar"))).y,
  });
  await expect(async () => {
    const hits = await line.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return [rect.top + 2, rect.top + rect.height / 2, rect.bottom - 2].map((y) =>
        element.contains(document.elementFromPoint(rect.left + 2, y)),
      );
    });
    expect(hits).toStrictEqual([true, true, true]);
  }).toPass();
}

/** 文字を font にし、高さ keyboard のキーボードを出して、入力欄の中身を lines に打ち直す */
async function typeLines(page: Page, font: number, keyboard: number, lines: readonly string[]) {
  await openWithFont(page, font);
  await sqlContent(page).click();
  await openKeyboard(page, keyboard);
  await expect(keyBarClose(page)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  for (const [index, line] of lines.entries()) {
    if (index > 0) await page.keyboard.press("Enter");
    await page.keyboard.type(line);
  }
  await expect(sqlLines(page)).toHaveText([...lines]);
}

const FIRST_LINE = "select id,";
const LAST_LINE = "min(id);";
const FIVE_LINES = [FIRST_LINE, "name,", "count(*),", "max(id),", LAST_LINE];

for (const [width, height, keyboard, font] of [
  [375, 568, 300, 32],
  [390, 400, 200, 16],
] as const) {
  test.describe(`入力欄がペインより高くなる ${width}×${height}px、文字 ${font}px`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("5 行の SQL の末尾を打つと最後の行が、1 行目に移ると 1 行目が、全部見えること", async ({
      page,
    }) => {
      await typeLines(page, font, keyboard, FIVE_LINES);
      await expect(sqlActiveLine(page)).toHaveText(LAST_LINE);
      await expectLineReadable(page, sqlLines(page).last());
      for (let count = 1; count < FIVE_LINES.length; count++) await page.keyboard.press("ArrowUp");
      await expect(sqlActiveLine(page)).toHaveText(FIRST_LINE);
      await expectLineReadable(page, sqlLines(page).first());
    });

    test("1 行の SQL を打つと、その行が全部見えること", async ({ page }) => {
      await typeLines(page, font, keyboard, ["select 917;"]);
      await expectLineReadable(page, sqlLines(page).first());
    });
  });
}

test.describe("キーボードを一度に開いて、ペインの高さが 0 になる画面", () => {
  test.use({ viewport: { width: 320, height: 520 }, hasTouch: true, isMobile: true });

  test("行と帯を隠し、打っている行が見えること", async ({ page }) => {
    await typeWithKeyboard(page, 32, 330);
    await expect(sqlRunButton(page)).toBeHidden();
    await expect(sqlSwitchTabs(page)).toBeHidden();
    await expectLineInView(sqlActiveLine(page), sqlScroller(page), {
      top: 0,
      bottom: (await boxOf(page.getByTestId("playground-code-key-bar"))).y,
    });
  });
});

test.describe("帯を操作している間に高さが足りなくなるとき", () => {
  test.use({ viewport: { width: 320, height: 520 }, hasTouch: true, isMobile: true });

  test("帯にフォーカスがある間は帯を隠さず、外れると隠すこと", async ({ page }) => {
    await typeWithKeyboard(page, 32, 200);
    await sqlSwitchSelectedTab(page).focus();
    await openKeyboard(page, 420);
    expect(await sampleVisibility(sqlSwitchTabList(page))).not.toContain(false);
    await expect(sqlSwitchSelectedTab(page)).toBeFocused();
    await sqlContent(page).focus();
    await expect(sqlSwitchTabs(page)).toBeHidden();
  });
});

test.describe("行を操作している間に高さが足りなくなるとき", () => {
  test.use({ viewport: { width: 320, height: 520 }, hasTouch: true, isMobile: true });

  for (const [name, control] of [
    ["「SQL を実行」", sqlRunButton],
    ["「?」", sqlHelpButton],
  ] as const) {
    test(`${name}にフォーカスがある間は行を隠さず、外れると隠すこと`, async ({ page }) => {
      await typeWithKeyboard(page, 16, 300);
      // constraint: 入力欄の外へ移るとキーの列が消えてペインが高くなるので、その分もキーボードを高くする
      await control(page).focus();
      await openKeyboard(page, 420);
      expect(await sampleVisibility(sqlRunButton(page))).not.toContain(false);
      await expect(control(page)).toBeFocused();
      await sqlContent(page).focus();
      await expect(sqlRunButton(page)).toBeHidden();
    });
  }

  test("フォーカスが無くても、説明を開いている間は行を隠さず、閉じると隠すこと", async ({
    page,
  }) => {
    await typeWithKeyboard(page, 16, 300);
    // constraint: iOS の Safari は、押したボタンにフォーカスを移さないので、フォーカスを動かさずに開く
    await sqlHelpButton(page).evaluate((button: HTMLElement) => button.click());
    const panel = await helpPanel(page, sqlHelpButton(page));
    await openKeyboard(page, 340);
    expect(await sampleVisibility(sqlRunButton(page))).not.toContain(false);
    await expect(panel).toBeVisible();
    await sqlHelpButton(page).evaluate((button: HTMLElement) => button.click());
    await expect(sqlRunButton(page)).toBeHidden();
  });
});

test.describe("記事の枠の中の入力中", () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test("高さが足りなくても、行を隠さないこと", async ({ page, baseURL }) => {
    const { frame, send } = await openFrame(page, baseURL ?? "", { controlsPanes: true });
    await articleFrameElement(page).evaluate((element) => {
      element.style.height = "100px";
    });
    await expect(sqlHelpButton(frame)).toHaveCount(1);
    // constraint: 枠では「?」が消えることで、set-typing が届いたと分かる
    await send({ type: "set-typing", version: 1, typing: true, hideFileTabs: true });
    await expect(sqlHelpButton(frame)).toHaveCount(0);
    expect(await sampleVisibility(sqlRunButton(frame))).not.toContain(false);
  });
});

/** DB を使う Node の教材を開き、文字を size にする */
async function openWithFont(page: Page, size: number, open = openStandalone) {
  await open(page);
  await page.evaluate((px) => {
    document.documentElement.style.fontSize = `${px}px`;
  }, size);
}

/** 「?」を押して開いた説明 */
async function openHelp(page: Page, button: Locator) {
  await button.click();
  const panel = await helpPanel(page, button);
  await expect(panel).toBeVisible();
  return panel;
}

/** 説明の中を送りながら、文字ごとに中心の座標を調べ、ほかの要素か画面の外で読めない文字を返す */
const unreadChars = (panel: Locator) =>
  panel.evaluate((element) => {
    const text = element.lastChild;
    if (!text?.textContent) return "説明の文が無い";
    const range = document.createRange();
    let unread = "";
    for (const [index, char] of Array.from(text.textContent).entries()) {
      if (char.trim() === "") continue;
      range.setStart(text, index);
      range.setEnd(text, index + 1);
      const box = element.getBoundingClientRect();
      const before = range.getBoundingClientRect();
      if (before.bottom > box.bottom) element.scrollTop += before.bottom - box.bottom;
      if (before.top < box.top) element.scrollTop -= box.top - before.top;
      const rect = range.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const hidden = [rect.top + 3, rect.top + rect.height / 2, rect.bottom - 3].some(
        (y) => !element.contains(document.elementFromPoint(x, y)),
      );
      if (hidden) unread += char;
    }
    return unread;
  });

/** DB を使う Node の教材を開き、エディタを出す */
async function openEditor(page: Page) {
  await fakeRuntimeBackend(page);
  await openNodeDatabasePage(page);
  await expect(editorContent(page)).toBeVisible();
}

for (const [name, width, height, touch] of [
  ["PC 1280×800px", 1280, 800, false],
  ["幅 320×568px のスマホ", 320, 568, true],
  ["横向き 844×390px の触る端末", 844, 390, true],
] as const) {
  test.describe(`${name}の説明`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("文字 32px で、エディタの「?」の説明の全文を読めること", async ({ page }) => {
      await openWithFont(page, 32, openEditor);
      const panel = await openHelp(page, editorHelpButton(page));
      await expect(async () => {
        expect(await unreadChars(panel)).toBe("");
        const help = await boxOf(panel);
        const button = await boxOf(editorHelpButton(page));
        expect(help.x + help.width).toBeCloseTo(button.x + button.width, 0);
      }).toPass();
    });

    test("通常の文字で、エディタと SQL の「?」の説明の全文を読めること", async ({ page }) => {
      await openStandalone(page);
      const sql = await openHelp(page, sqlHelpButton(page));
      await expect(async () => {
        expect(await unreadChars(sql)).toBe("");
      }).toPass();
      await sqlHelpButton(page).press("Escape");
      // constraint: 幅の狭い画面と低い画面は、ペインを 1 つずつ出すので、エディタのペインに戻る
      if (width < 768 || height < 500) await paneTab(page, "エディタ").click();
      const editor = await openHelp(page, editorHelpButton(page));
      await expect(async () => {
        expect(await unreadChars(editor)).toBe("");
      }).toPass();
    });
  });
}

test.describe("文字を大きくしたときの説明", () => {
  test.describe("横向き 844×390px、文字 32px", () => {
    test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

    test("上に開く説明は、上の端が画面の中にあり、ホイールで最後の行まで読めること", async ({
      page,
    }) => {
      await openWithFont(page, 32);
      // constraint: 「?」が画面の下の端にあると説明が上に収まるので、画面の中ほどへ送る
      await sqlHelpButton(page).evaluate((button) => button.scrollIntoView({ block: "center" }));
      const panel = await openHelp(page, sqlHelpButton(page));
      await expect(async () => {
        expect((await boxOf(panel)).y).toBeGreaterThanOrEqual(0);
      }).toPass();
      expect(await panel.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
        true,
      );
      await panel.hover();
      await page.mouse.wheel(0, 2000);
      await expect(async () => {
        const lastVisible = await panel.evaluate((element) => {
          const range = document.createRange();
          const text = element.lastChild;
          if (!text?.textContent) return false;
          range.setStart(text, text.textContent.length - 1);
          range.setEnd(text, text.textContent.length);
          const rect = range.getBoundingClientRect();
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          );
          return element.contains(hit);
        });
        expect(lastVisible).toBe(true);
      }).toPass();
    });

    test("下に開くエディタの説明は、下の端まで画面の中にあること", async ({ page }) => {
      await openWithFont(page, 32, async (target) => {
        await fakeRuntimeBackend(target);
        await openNodeDatabasePage(target);
        await expect(editorContent(target)).toBeVisible();
      });
      const panel = await openHelp(page, editorHelpButton(page));
      await expect(async () => {
        const box = await boxOf(panel);
        expect(box.y + box.height).toBeLessThanOrEqual(390);
      }).toPass();
    });
  });

  test.describe("幅 320px、文字 24px", () => {
    test.use({ viewport: { width: 320, height: 640 } });

    test("説明の左の端が画面の中にあること", async ({ page }) => {
      await openWithFont(page, 24);
      const panel = await openHelp(page, sqlHelpButton(page));
      await expect(async () => {
        expect((await boxOf(panel)).x).toBeGreaterThanOrEqual(0);
      }).toPass();
    });
  });

  test.describe("開いたまま 390×844px から横向きに変える", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("説明の上の端が画面の中にあること", async ({ page }) => {
      await openWithFont(page, 32);
      const panel = await openHelp(page, sqlHelpButton(page));
      await page.setViewportSize({ width: 844, height: 390 });
      // constraint: 「?」が画面の下の端にあると説明が上に収まるので、中ほどへ送ってから、もう一度大きさを変える
      await sqlHelpButton(page).evaluate((button) => button.scrollIntoView({ block: "center" }));
      await page.setViewportSize({ width: 844, height: 389 });
      await expect(async () => {
        expect((await boxOf(panel)).y).toBeGreaterThanOrEqual(0);
      }).toPass();
    });
  });
});

test("Esc の後の Tab は、「SQL を実行」、「?」の順に移ること", async ({ page }) => {
  await openStandalone(page);
  await sqlContent(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(sqlRunButton(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sqlHelpButton(page)).toBeFocused();
});

test("入力欄の名前は「SQL」で、キーの操作の説明を持ち、「query.sql」を読み上げないこと", async ({
  page,
}) => {
  await openStandalone(page);
  await expect(sqlTextbox(page)).toHaveAccessibleDescription(/Esc の後の Tab/);
  expect(await sqlRegion(page).ariaSnapshot()).not.toContain("query.sql");
  await expect(anyTab(page, "query.sql")).toHaveCount(0);
});

test("開いた説明は、外を押すと閉じること", async ({ page }) => {
  await openStandalone(page);
  const button = sqlHelpButton(page);
  await button.click();
  const panel = await helpPanel(page, button);
  await expect(panel).toBeVisible();
  await sqlResult(page).click();
  await expect(panel).toHaveCount(0);
});

test("結果が無いとき、実行中、結果があるときで、実行の行の高さと「?」の位置が変わらないこと", async ({
  page,
}) => {
  await openStandalone(page);
  const place = async () => ({
    row: await boxOf(sqlRunRow(page)),
    help: await boxOf(sqlHelpButton(page)),
  });
  const before = await place();
  await sqlContent(page).fill("select pg_sleep(2), 766 as answer");
  await sqlRunButton(page).click();
  await expect(sqlRunButton(page)).toHaveAttribute("aria-busy", "true");
  expect(await place()).toStrictEqual(before);
  await waitForSql(sqlResultTable(page));
  expect(await place()).toStrictEqual(before);
});

test("SQL のペインは、説明を閉じた状態と開いた状態で、axe の違反が無いこと", async ({ page }) => {
  await openStandalone(page);
  const violations = async () =>
    (await new AxeBuilder({ page }).analyze()).violations.map((violation) => violation.id);
  const button = sqlHelpButton(page);
  await expect(button).toHaveAttribute("aria-expanded", "false");
  expect(await violations()).toStrictEqual([]);
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(await helpPanel(page, button)).toBeVisible();
  expect(await violations()).toStrictEqual([]);
});

test.describe("触る端末の「?」", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("押せる範囲が 44×44px であること", async ({ page }) => {
    await openStandalone(page);
    const missed = await sqlHelpButton(page).evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const [x, y] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
      return [-21.5, 21.5]
        .flatMap((dx) => [-21.5, 21.5].map((dy) => [x + dx, y + dy] as const))
        .filter(([px, py]) => !button.contains(document.elementFromPoint(px, py))).length;
    });
    expect(missed).toBe(0);
  });
});

/** 押して開いた説明が、ボタンの下に出る */
async function expectOpensBelow(page: Page, button: Locator) {
  await button.click();
  const panel = await helpPanel(page, button);
  await expect(panel).toBeVisible();
  const box = await boxOf(button);
  expect((await boxOf(panel)).y).toBeGreaterThanOrEqual(box.y + box.height);
}

test("エディタの「?」は、今と同じく下に開くこと", async ({ page }) => {
  await openStandalone(page);
  await expectOpensBelow(page, editorHelpButton(page));
});

test("SQL だけの教材は、「query.sql」の段に「保存」と「?」があり、説明が下に開くこと", async ({
  page,
}) => {
  await openCode(page, "?runtimes=sql");
  await waitForSql(sqlContent(page));
  await expect(anyTab(page, "query.sql")).toBeVisible();
  const tab = await boxOf(anyTab(page, "query.sql"));
  for (const control of [saveButton(page), sqlHelpButton(page)]) {
    const box = await boxOf(control);
    expect(box.y + box.height / 2).toBeCloseTo(tab.y + tab.height / 2, -1);
  }
  await expectOpensBelow(page, sqlHelpButton(page));
});
