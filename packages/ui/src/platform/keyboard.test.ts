import { describe, expect, it } from "vite-plus/test";

import { keyboardHeight } from "./keyboard";

describe("画面のキーボードが覆う高さ", () => {
  it.each([
    ["見えている領域が低くなった分", 500, 0, 1, 300],
    ["上端の位置の分は引く", 500, 100, 1, 200],
    ["アドレス欄の伸び縮みは数えない", 700, 0, 1, 0],
    ["ピンチで拡大している間は 0", 400, 0, 2, 0],
    ["拡大率の端数の誤差は 1 とみなす", 500, 0, 1.01, 300],
  ] as const)("%s", (_, visible, offsetTop, scale, expected) => {
    expect(keyboardHeight(800, visible, offsetTop, scale)).toBe(expected);
  });
});
