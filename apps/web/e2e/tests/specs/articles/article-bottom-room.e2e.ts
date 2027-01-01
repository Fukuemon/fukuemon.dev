import { expect, type Page, test } from "@playwright/test";

import { type StubFrame, stubConnectedPlayground } from "../../fixtures/stub-playground";
import { present } from "../../fixtures/present";
import {
  barActions,
  barSave,
  codeOpen,
  frameReceived,
  paneBar,
  playgroundEmbedFrame,
} from "../../selectors/article-body";

const ARTICLE = "/articles/article-elements/playground-node/";
const PHONE = { width: 390, height: 844 };
const LOW = { width: 667, height: 375 };

const openPane = async (page: Page, frame: StubFrame, viewport = PHONE) => {
  await page.setViewportSize(viewport);
  await stubConnectedPlayground(page, frame);
  await page.goto(ARTICLE);
  await codeOpen(page).click();
};

/** iframe の下端が、下のバーの上端より下にはみ出す高さ（px） */
const underBar = async (page: Page) => {
  const [frame, bar] = await Promise.all([
    playgroundEmbedFrame(page).boundingBox(),
    paneBar(page).boundingBox(),
  ]);
  return present(frame).y + present(frame).height - present(bar).y;
};

/** 枠が最後に受けた知らせが、下のバーが覆う高さ height（px）であること */
const expectSentRoom = (page: Page, height: number) =>
  expect(frameReceived(page, "set-bottom-room").last()).toContainText(`"height":${height}}`);

test("高さを受け取ったと知らせない枠では、iframe を下のバーの上で止める", async ({ page }) => {
  await openPane(page, {});
  await expect(frameReceived(page, "set-bottom-room").last()).not.toContainText('"height":0}');

  await expect.poll(() => underBar(page)).toBeLessThanOrEqual(0);
});

test("高さを受け取った枠では、iframe を下のバーの後ろまで伸ばし、覆う高さを伝える", async ({
  page,
}) => {
  await openPane(page, { placesRoom: true, placesActions: true });

  await expect.poll(() => underBar(page)).toBeGreaterThan(0);
  const bar = present(await paneBar(page).boundingBox());
  await expectSentRoom(page, Math.ceil(PHONE.height - bar.y));
});

test("「保存」と「実行」が記事のバーにあるときは、その行まで含めた高さを伝える", async ({
  page,
}) => {
  await openPane(page, { placesRoom: true });
  await expect(barSave(page)).toBeVisible();
  const row = present(await barActions(page).boundingBox());

  await expectSentRoom(page, Math.ceil(PHONE.height - row.y));
});

test("低い横向きでは 0 を伝え、iframe を下のバーの上で止める", async ({ page }) => {
  await openPane(page, { placesRoom: true }, LOW);
  await expectSentRoom(page, 0);
  await expect.poll(() => underBar(page)).toBeLessThanOrEqual(0);
});
