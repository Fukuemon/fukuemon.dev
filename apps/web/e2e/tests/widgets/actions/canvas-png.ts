import type { Locator } from "@playwright/test";

/**
 * canvas が最後に描いた絵を、PNG で返す。画面のスクリーンショットと違い、和紙の文のような canvas の外の要素を含まない。
 * WebGL の canvas は、`keepWebglFrame` を呼んで開いたページで読む。呼ばずに開いたページでは、空の絵どうしを比べないよう例外を投げる。
 * @param clip 切り出す範囲。ビューポートの左上からの CSS の px で渡す。canvas の外にはみ出した分は除き、canvas と重ならないとき、有限の数でない値があるとき、canvas の表示の幅か高さが 0 以下のときは例外を投げる。拡大率は表示の幅から求めるので、canvas の縦横の表示の比は描画の大きさと同じにする。渡さなければ、canvas の全体を返す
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
    const fail = () =>
      new Error(
        `切り出す範囲が不正か、canvas と重ならない。範囲は x=${area.x}、y=${area.y}、width=${area.width}、height=${area.height}、canvas は ${c.width}x${c.height}、表示の大きさは ${box.width}x${box.height}`,
      );
    const values = [area.x, area.y, area.width, area.height, box.width, box.height];
    if (!values.every(Number.isFinite) || box.width <= 0 || box.height <= 0) throw fail();
    const scale = c.width / box.width;
    const left = Math.max(0, Math.round((area.x - box.x) * scale));
    const top = Math.max(0, Math.round((area.y - box.y) * scale));
    const right = Math.min(c.width, Math.round((area.x + area.width - box.x) * scale));
    const bottom = Math.min(c.height, Math.round((area.y + area.height - box.y) * scale));
    const width = right - left;
    const height = bottom - top;
    if (!(width > 0 && height > 0)) throw fail();
    const part = document.createElement("canvas");
    part.width = width;
    part.height = height;
    const ctx = part.getContext("2d");
    if (!ctx) throw new Error("2D の context を作れない");
    ctx.drawImage(c, -left, -top);
    return part.toDataURL("image/png");
  }, clip);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
};
