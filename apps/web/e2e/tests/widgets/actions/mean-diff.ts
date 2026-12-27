import type { Page } from "@playwright/test";

/** 2 枚の PNG の画素の差の平均（0〜255）を、ブラウザの 2D canvas で求める。幅か高さが違う 2 枚を渡したときは例外を投げる */
export const meanDiff = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async (pngs) => {
      const [pa, pb] = await Promise.all(
        pngs.map(async (b64) => {
          const img = await createImageBitmap(
            await (await fetch(`data:image/png;base64,${b64}`)).blob(),
          );
          try {
            const ctx = new OffscreenCanvas(img.width, img.height).getContext("2d");
            if (!ctx) throw new Error("2D の context を作れない");
            ctx.drawImage(img, 0, 0);
            return ctx.getImageData(0, 0, img.width, img.height);
          } finally {
            img.close();
          }
        }),
      );
      if (!pa || !pb) throw new Error("比べる PNG が 2 枚無い");
      if (pa.width !== pb.width || pa.height !== pb.height) {
        throw new Error(
          `比べる 2 枚の PNG の大きさが違う。1 枚目は ${pa.width}x${pa.height}、2 枚目は ${pb.width}x${pb.height}`,
        );
      }
      return (
        pa.data.reduce((sum, v, i) => sum + Math.abs(v - (pb.data[i] ?? Number.NaN)), 0) /
        pa.data.length
      );
    },
    [a.toString("base64"), b.toString("base64")],
  );
