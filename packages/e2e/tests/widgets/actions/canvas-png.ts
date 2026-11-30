import type { Locator } from "@playwright/test";

/**
 * canvas が最後に描いた絵を、PNG で返す。画面のスクリーンショットと違い、和紙の文のような canvas の外の要素を含まない。
 * WebGL の canvas は、`keepWebglFrame` を呼んで開いたページで読む。呼ばずに開いたページでは、空の絵どうしを比べないよう例外を投げる。
 * @param clip 切り出す範囲。ページの左上からの CSS の px で渡す。canvas の外にはみ出した分は除く。渡さなければ、canvas の全体を返す
 */
export const canvasPng = async (
  canvas: Locator,
  clip?: { x: number; y: number; width: number; height: number },
): Promise<Buffer> => {
  const url = await canvas.evaluate((c: HTMLCanvasElement, area) => {
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    if (gl && !gl.getContextAttributes()?.preserveDrawingBuffer) {
      throw new Error(
        "WebGL の canvas に preserveDrawingBuffer が無い。keepWebglFrame を呼んでから開く",
      );
    }
    if (!area) return c.toDataURL("image/png");
    const box = c.getBoundingClientRect();
    const scale = c.width / box.width;
    const left = Math.max(0, Math.round((area.x - box.x) * scale));
    const top = Math.max(0, Math.round((area.y - box.y) * scale));
    const part = document.createElement("canvas");
    part.width = Math.min(c.width - left, Math.round(area.width * scale));
    part.height = Math.min(c.height - top, Math.round(area.height * scale));
    part.getContext("2d")!.drawImage(c, -left, -top);
    return part.toDataURL("image/png");
  }, clip);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
};
