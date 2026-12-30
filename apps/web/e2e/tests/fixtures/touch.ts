import type { Locator, Page } from "@playwright/test";

import { present } from "./present";

type Point = Awaited<ReturnType<typeof center>>;

/** 指を止めてから離し、離した速さを 0 にするための時間 */
const REST_MS = 150;
const STEPS = 6;
/** 速い払いで送る入力の間隔 */
const FLICK_SECONDS = 0.02;

/** 要素の中央の位置 */
export async function center(locator: Locator) {
  const box = present(await locator.boundingBox());
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** ミリ秒の間、描画を繰り返す */
export const rest = (page: Page, ms = REST_MS) =>
  page.evaluate(
    (length) =>
      new Promise<void>((done) => {
        const start = performance.now();
        const tick = (now: number) => (now - start > length ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    ms,
  );

/** ブラウザの指の入力を送る。`touch-action` と pointer のイベントが実機と同じように働く */
export async function fingers(page: Page) {
  const session = await page.context().newCDPSession(page);
  const send = (
    type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
    points: Point[],
    timestamp?: number,
  ) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map((point, id) => ({ ...point, id })),
      ...(timestamp === undefined ? {} : { timestamp }),
    });
  const move = async (from: Point, to: Point, steps = STEPS) => {
    for (let step = 1; step <= steps; step += 1) {
      const ratio = step / steps;
      await send("touchMove", [
        { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio },
      ]);
    }
  };
  return {
    start: (...points: Point[]) => send("touchStart", points),
    move,
    end: () => send("touchEnd", []),
    /** 端末の操作に指を取られたときの pointercancel を起こす */
    cancel: () => send("touchCancel", []),
    /** from から to まで指を 1 回で動かして離す。入力の時刻を指定するので、端末の負荷で速さが変わらない */
    async flick(from: Point, to: Point) {
      const began = Date.now() / 1000;
      await send("touchStart", [from], began);
      await send("touchMove", [to], began + FLICK_SECONDS);
      await send("touchEnd", [], began + FLICK_SECONDS * 2);
    },
    /** from から to まで指を動かし、止めてから離す */
    async drag(from: Point, to: Point) {
      await send("touchStart", [from]);
      await move(from, to);
      await rest(page);
      await send("touchEnd", []);
    },
  };
}
