import type { Locator } from "@playwright/test";

const luminance = (rgb: number[]) => {
  const [r = 0, g = 0, b = 0] = rgb
    .map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** 文字と塗りのコントラスト比。色の形式に依らないように、canvas に描いた画素から求める。不透明でない色は、下の色が分からないので失敗させる */
export const textContrast = async (target: Locator) => {
  const [text = [], fill = []] = await target.evaluate((el) => {
    const context = document.createElement("canvas").getContext("2d");
    if (!context) throw new Error("canvas が使えない");
    const style = getComputedStyle(el);
    return [style.color, style.backgroundColor].map((color) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
      if (a < 255) throw new Error(`不透明でない色は比べられない: ${color}`);
      return [r, g, b];
    });
  });
  const [high = 0, low = 0] = [luminance(text), luminance(fill)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
};
