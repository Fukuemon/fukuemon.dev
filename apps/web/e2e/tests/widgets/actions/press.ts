import type { Locator, Page } from "@playwright/test";

import { waitForPresentedFrames } from "../waits/presented-frames";

type Point = Readonly<{ x: number; y: number }>;

/**
 * `element` を target にして、`at` の位置の押し始めと click を送る。
 * 位置が砂の上で target だけが要素になるので、反応しない要素の判定だけを確かめられる。リンクは移動させない。
 */
export const pressOn = (element: Locator, at: Point) =>
  element.evaluate((el, { x, y }) => {
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, isPrimary: true };
    el.addEventListener("click", (event) => event.preventDefault(), { once: true });
    el.dispatchEvent(new PointerEvent("pointerdown", { ...init, pointerType: "mouse" }));
    el.dispatchEvent(new PointerEvent("click", { ...init, pointerType: "mouse", detail: 1 }));
  }, at);

/** `element` に、`at` の位置の指のイベントを順に送る。`pointerId` が 1 の指を主の指にする */
export const sendPointers = (
  element: Locator,
  at: Point,
  events: readonly (readonly [type: string, pointerId: number])[],
) =>
  element.evaluate(
    (el, { point, list }) => {
      for (const [type, pointerId] of list) {
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: point.x,
            clientY: point.y,
            pointerId,
            isPrimary: pointerId === 1,
            pointerType: "touch",
          }),
        );
      }
    },
    { point: at, list: events },
  );

/** `points` の順に、その位置にある要素へマウスの移動を続けて送る */
export const moveMouseAtOnce = (page: Page, points: readonly Point[]) =>
  page.evaluate((list) => {
    for (const { x, y } of list) {
      document.elementFromPoint(x, y)?.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: x,
          clientY: y,
          isPrimary: true,
          pointerType: "mouse",
        }),
      );
    }
  }, points);

/** ペンで `at` を押して離す */
export const penPress = async (page: Page, { x, y }: Point) => {
  const session = await page.context().newCDPSession(page);
  const event = { x, y, button: "left", clickCount: 1, pointerType: "pen" } as const;
  await session.send("Input.dispatchMouseEvent", { ...event, type: "mousePressed" });
  await session.send("Input.dispatchMouseEvent", { ...event, type: "mouseReleased" });
};

/** `from` から `to` まで指でなぞり、指を止めてから離す。慣性のスクロールを出さない */
export const swipe = async (page: Page, from: Point, to: Point) => {
  const session = await page.context().newCDPSession(page);
  // constraint: Input.synthesizeScrollGesture は Linux の headless の Chromium でスクロールしないことがあるので、指の動きを 1 点ずつ送る(2026-12-27 に PR 708 の CI で確認)
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let i = 1; i <= 10; i++) {
    const point = {
      x: from.x + ((to.x - from.x) * i) / 10,
      y: from.y + ((to.y - from.y) * i) / 10,
    };
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  // constraint: 指が動いたまま離すと慣性のスクロールが実際の時刻で続くので、同じ位置の移動をコマを空けて送ってから離す
  for (let i = 0; i < 5; i++) {
    await waitForPresentedFrames(page, 6);
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
