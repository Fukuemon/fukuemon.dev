import type { Locator } from "@playwright/test";

const STEPS = 6;

/** 要素の中央から、指を 1 本当てて動かして離す。`hasTouch` のコンテキストで呼ぶ。 */
export async function swipe(target: Locator, distance: { x: number; y: number }) {
  const box = await target.boundingBox();
  if (!box) throw new Error("指を当てる要素が出ていない");
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const session = await target.page().context().newCDPSession(target.page());
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let step = 1; step <= STEPS; step += 1) {
    const ratio = step / STEPS;
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: from.x + distance.x * ratio, y: from.y + distance.y * ratio }],
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}
