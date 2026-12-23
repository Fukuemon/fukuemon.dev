import type { Page } from "@playwright/test";

/**
 * ページが作る WebGL の context に `preserveDrawingBuffer: true` を足し、描いた後も canvas の画素を読めるようにする。開く前に呼ぶ。
 * 足さないと、画面に出した後の canvas の画素は消え、`toDataURL` が空の絵を返す。
 */
export const keepWebglFrame = (page: Page) =>
  page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, canvas, [type, attributes]: [string, object?]): unknown {
        const keep = type === "webgl" || type === "webgl2";
        return Reflect.apply(target, canvas, [
          type,
          keep ? { ...attributes, preserveDrawingBuffer: true } : attributes,
        ]);
      },
    });
  });
