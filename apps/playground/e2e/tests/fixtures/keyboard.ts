import { expect, type Locator, type Page } from "@playwright/test";

/** 見えている領域の上端の位置と、ピンチの拡大率。 */
type Viewport = { offsetTop?: number; scale?: number };

/**
 * 画面のキーボードの代わりに、ページの `visualViewport` の高さを height だけ低くする。
 * 拡大率を渡すと、実物と同じく、高さを拡大した分だけさらに低くする。
 */
export const openKeyboard = (
  page: Page,
  height: number,
  { offsetTop = 0, scale = 1 }: Viewport = {},
) =>
  page.evaluate(
    ({ covered, top, zoom }) => {
      const viewport = window.visualViewport;
      if (!viewport) throw new Error("visualViewport が無い");
      Object.defineProperties(viewport, {
        height: { configurable: true, get: () => (window.innerHeight - covered) / zoom },
        offsetTop: { configurable: true, get: () => top },
        scale: { configurable: true, get: () => zoom },
      });
      for (const type of ["resize", "scroll"]) viewport.dispatchEvent(new Event(type));
    },
    { covered: height, top: offsetTop, zoom: scale },
  );

/** `openKeyboard` で差し替えた値を戻す。 */
export const closeKeyboard = (page: Page) =>
  page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("visualViewport が無い");
    for (const name of ["height", "offsetTop", "scale"]) Reflect.deleteProperty(viewport, name);
    viewport.dispatchEvent(new Event("resize"));
  });

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

/** 行の上端と下端が、エディタの見える範囲と、画面の top から bottom までの両方に収まる。 */
export const expectLineInView = (
  line: Locator,
  scroller: Locator,
  { top, bottom }: { top: number; bottom: number },
) =>
  expect(async () => {
    const lineBox = await boxOf(line);
    const view = await boxOf(scroller);
    expect(lineBox.y).toBeGreaterThanOrEqual(Math.max(view.y, top) - 1);
    expect(lineBox.y + lineBox.height).toBeLessThanOrEqual(
      Math.min(view.y + view.height, bottom) + 1,
    );
  }).toPass();
