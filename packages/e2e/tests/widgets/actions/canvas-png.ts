import type { Locator } from "@playwright/test";

/**
 * canvas が最後に描いた絵を、PNG で返す。画面のスクリーンショットと違い、和紙の文のような canvas の外の要素を含まない。
 * WebGL の canvas は、`keepWebglFrame` を呼んで開いたページで読む。
 */
export const canvasPng = async (canvas: Locator): Promise<Buffer> => {
  const url = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL("image/png"));
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
};
