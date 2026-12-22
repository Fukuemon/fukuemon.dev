import type { Page } from "@playwright/test";

/** PNG の全ての画素が同じ色なら true を返す。何も描かれていない絵どうしを比べないために使う */
export const isSingleColor = (page: Page, png: Buffer) =>
  page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const ctx = new OffscreenCanvas(img.width, img.height).getContext("2d");
    if (!ctx) throw new Error("2D の context を作れない");
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, img.width, img.height);
    return data.every((v, i) => v === data[i % 4]);
  }, png.toString("base64"));
