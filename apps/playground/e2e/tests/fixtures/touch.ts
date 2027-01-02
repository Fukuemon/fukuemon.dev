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

/** 中心から上下左右の端の近くの点。44×44px の押せる範囲の、中心から 21.5px の位置。 */
const EDGE = 21.5;
export const EDGE_POINTS = [
  [-EDGE, 0],
  [EDGE, 0],
  [0, -EDGE],
  [0, EDGE],
] as const;

/**
 * 要素の中心から dx, dy ずれた座標を押し、押されたボタンかリンクの名前を返す。押した先の処理は、起こさない。
 *
 * @param target - 座標の基準にする要素
 * @returns 押されたボタンかリンクの `aria-label` か文。どちらの外を押しても空の文字列
 * @example
 * await pressedAt(saveButton(page), 21.5, 0);
 */
export async function pressedAt(target: Locator, dx: number, dy: number) {
  const box = await target.boundingBox();
  if (!box) throw new Error("押す要素が出ていない");
  const page = target.page();
  await page.evaluate(() => {
    document.documentElement.dataset["pressed"] = "";
    window.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        const button =
          event.target instanceof Element ? event.target.closest("button, a") : undefined;
        document.documentElement.dataset["pressed"] =
          button?.getAttribute("aria-label") ?? button?.textContent ?? "";
      },
      { capture: true, once: true },
    );
  });
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
  return page.evaluate(() => document.documentElement.dataset["pressed"]);
}
