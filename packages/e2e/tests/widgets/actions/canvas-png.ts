import type { Locator } from "@playwright/test";

/**
 * canvas が最後に描いた絵を、PNG で返す。画面のスクリーンショットと違い、和紙の文のような canvas の外の要素を含まない。
 * WebGL の canvas は、`keepWebglFrame` を呼んで開いたページで読む。呼ばずに開いたページでは、空の絵どうしを比べないよう例外を投げる。
 */
export const canvasPng = async (canvas: Locator): Promise<Buffer> => {
  const url = await canvas.evaluate((c: HTMLCanvasElement) => {
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    if (gl && !gl.getContextAttributes()?.preserveDrawingBuffer) {
      throw new Error(
        "WebGL の canvas に preserveDrawingBuffer が無い。keepWebglFrame を呼んでから開く",
      );
    }
    return c.toDataURL("image/png");
  });
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
};
