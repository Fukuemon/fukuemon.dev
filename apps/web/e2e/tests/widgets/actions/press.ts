import type { Locator, Page } from "@playwright/test";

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

/** ペンで `at` を押して離す */
export const penPress = async (page: Page, { x, y }: Point) => {
  const session = await page.context().newCDPSession(page);
  const event = { x, y, button: "left", clickCount: 1, pointerType: "pen" } as const;
  await session.send("Input.dispatchMouseEvent", { ...event, type: "mousePressed" });
  await session.send("Input.dispatchMouseEvent", { ...event, type: "mouseReleased" });
};

/** `from` から `to` まで指でなぞる */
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
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
