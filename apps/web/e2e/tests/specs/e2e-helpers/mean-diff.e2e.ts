import { expect, test, type Page } from "@playwright/test";

import { meanDiff } from "../../widgets/actions/mean-diff";

type Fill = "gradient" | readonly [number, number, number, number];

const createPng = async (
  page: Page,
  width: number,
  height: number,
  fill: Fill,
): Promise<Buffer> => {
  const url = await page.evaluate(
    ({ w, h, pattern }) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D の context を作れない");
      const image = ctx.createImageData(w, h);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const offset = (y * w + x) * 4;
          if (pattern === "gradient") {
            image.data[offset] = x % 256;
            image.data[offset + 1] = y % 256;
            image.data[offset + 2] = 7;
            image.data[offset + 3] = 255;
          } else {
            image.data[offset] = pattern[0];
            image.data[offset + 1] = pattern[1];
            image.data[offset + 2] = pattern[2];
            image.data[offset + 3] = pattern[3];
          }
        }
      }
      ctx.putImageData(image, 0, 0);
      return canvas.toDataURL("image/png");
    },
    { w: width, h: height, pattern: fill },
  );
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
};

test.describe("E2E ヘルパー", () => {
  test.describe("meanDiff", () => {
    test("1 枚目のほうが大きい 2 枚を渡した場合、2 枚の幅と高さを含むエラーで失敗すること", async ({
      page,
    }) => {
      const large = await createPng(page, 100, 80, "gradient");
      const small = await createPng(page, 50, 40, "gradient");
      await expect(meanDiff(page, large, small)).rejects.toThrow(/100x80.*50x40/);
    });

    test("1 枚目のほうが小さい 2 枚を渡した場合、2 枚の幅と高さを含むエラーで失敗すること", async ({
      page,
    }) => {
      const small = await createPng(page, 50, 40, "gradient");
      const large = await createPng(page, 100, 80, "gradient");
      await expect(meanDiff(page, small, large)).rejects.toThrow(/50x40.*100x80/);
    });

    test("画素数が同じで縦横が入れ替わった 2 枚を渡した場合、2 枚の幅と高さを含むエラーで失敗すること", async ({
      page,
    }) => {
      const wide = await createPng(page, 100, 50, "gradient");
      const tall = await createPng(page, 50, 100, "gradient");
      await expect(meanDiff(page, wide, tall)).rejects.toThrow(/100x50.*50x100/);
    });

    test("幅が同じで高さが違う 2 枚を渡した場合、2 枚の幅と高さを含むエラーで失敗すること", async ({
      page,
    }) => {
      const tall = await createPng(page, 100, 80, "gradient");
      const short = await createPng(page, 100, 40, "gradient");
      await expect(meanDiff(page, tall, short)).rejects.toThrow(/100x80.*100x40/);
    });

    test("高さが同じで幅が違う 2 枚を渡した場合、2 枚の幅と高さを含むエラーで失敗すること", async ({
      page,
    }) => {
      const wide = await createPng(page, 100, 80, "gradient");
      const narrow = await createPng(page, 50, 80, "gradient");
      await expect(meanDiff(page, wide, narrow)).rejects.toThrow(/100x80.*50x80/);
    });

    test("同じ大きさの 2 枚を渡した場合、画素の差の平均を返すこと", async ({ page }) => {
      const gradientA = await createPng(page, 100, 80, "gradient");
      const gradientB = await createPng(page, 100, 80, "gradient");
      expect(await meanDiff(page, gradientA, gradientB)).toBe(0);

      const dark = await createPng(page, 100, 80, [10, 20, 30, 255]);
      const light = await createPng(page, 100, 80, [50, 100, 150, 255]);
      expect(await meanDiff(page, dark, light)).toBe(60);
    });
  });
});
