import AxeBuilder from "@axe-core/playwright";
import { expect, type FrameLocator, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openProjectFrame } from "../../fixtures/connected";
import {
  editorContent,
  embeddedFocus,
  paneTabs,
  sqlContent,
  paneLogTab,
  terminalTextarea,
  panelTab,
} from "../../selectors/code-page";

const connect = { type: "connect", version: 1, controlsPanes: true };
const showPane = (pane: string) => ({ type: "show-pane", version: 1, pane, focus: true });

const logTabs = (frame: FrameLocator) => frame.getByTestId("playground-code-log-tabs");

test.beforeEach(async ({ page }) => {
  await fakeRuntimeBackend(page);
});

test("記事と接続した枠は、記事が選んだペインだけを出し、フォーカスを移す", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { frame, send, received } = await openProjectFrame(page, baseURL ?? "", "node");
  await expect(editorContent(frame)).toBeVisible();

  await send(connect);

  await expect
    .poll(async () => (await received()).map((message) => message.type))
    .toContain("ready");
  await expect(paneTabs(frame)).toBeHidden();
  await expect(frame.getByTestId("playground-code-run")).toBeHidden();
  await expect(frame.getByTestId("playground-code-menu")).toBeVisible();

  await send(showPane("log"));
  await expect(logTabs(frame)).toBeVisible();
  await expect(embeddedFocus(frame)).toHaveAttribute("aria-selected", "true");

  await send(showPane("terminal"));
  await expect(terminalTextarea(frame)).toBeFocused();

  await send(showPane("editor"));
  await expect(editorContent(frame)).toBeFocused();

  await editorContent(frame).click();
  await expect
    .poll(async () => (await received()).map((message) => message.type))
    .toContain("expand");
});

test("高さが 500px 未満でも、接続した枠には左の縦のタブを出さない", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 800, height: 400 });
  const { frame, send } = await openProjectFrame(page, baseURL ?? "", "node");
  await expect(paneTabs(frame)).toHaveAttribute("aria-orientation", "vertical");

  await send(connect);

  await expect(paneTabs(frame)).toBeHidden();
  await expect(editorContent(frame)).toBeVisible();
});

test("メッセージが来ない枠は、枠のタブで操作できる", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { frame, received } = await openProjectFrame(page, baseURL ?? "", "node");

  await paneLogTab(frame).click();

  await expect(logTabs(frame)).toBeVisible();
  await expect(frame.getByTestId("playground-code-run")).toBeVisible();
  expect(await received()).toStrictEqual([]);
});

test("SQL だけの教材の枠は、プレビューに結果とテーブルと ER 図の切り替えを出す", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { frame, send } = await openProjectFrame(page, baseURL ?? "", "sql");
  await expect(sqlContent(frame)).toBeVisible();

  await send(connect);
  await send(showPane("preview"));

  await expect(frame.getByTestId("playground-code-sql-switch")).toBeVisible();
  await expect(frame.getByTestId("playground-code-sql-tabs")).toBeHidden();
  await expect(frame.getByTestId("playground-code-menu")).toBeVisible();
});

test("記事がペインを切り替えない広い枠は、エディタの下に「プレビュー」などのタブを置く", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 666, height: 700 });
  const { frame, send, received } = await openProjectFrame(page, baseURL ?? "", "node");
  await expect(editorContent(frame)).toBeVisible();

  await send({ ...connect, controlsPanes: false });

  await expect
    .poll(async () => (await received()).map((message) => message.type))
    .toContain("ready");
  await expect(panelTab(frame, "プレビュー")).toHaveAttribute("aria-selected", "true");
  await expect(editorContent(frame)).toBeVisible();
  await expect(frame.getByTestId("playground-code-run")).toBeVisible();

  await panelTab(frame, "コンソール").click();

  await expect(panelTab(frame, "コンソール")).toHaveAttribute("aria-selected", "true");
  await expect(logTabs(frame)).toBeHidden();
  // constraint: この枠を置くテスト用のページは見出しを持たないので、ページの見出しの規則だけを外す
  const axe = new AxeBuilder({ page }).include("iframe").disableRules(["page-has-heading-one"]);
  expect((await axe.analyze()).violations).toStrictEqual([]);
});
