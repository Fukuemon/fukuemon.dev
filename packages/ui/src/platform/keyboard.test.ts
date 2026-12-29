import { describe, expect, it } from "vite-plus/test";

import { keyboardInsets } from "./keyboard";

const at = (height: number, offsetTop = 0, scale = 1) => ({
  layoutHeight: 800,
  height,
  offsetTop,
  scale,
});

const typing = { covered: 300, bottom: 300, top: 0 };

describe("画面のキーボードで入力しているかと面の位置", () => {
  it.each([
    ["見えている領域が低くなった分", at(500), typing],
    [
      "上端の位置は、覆う高さから引かず、下端の位置から引く",
      at(500, 100),
      { covered: 300, bottom: 200, top: 100 },
    ],
    ["下端の位置は負にしない", at(500, 350), { covered: 300, bottom: 0, top: 350 }],
    ["アドレス欄の伸び縮みは数えない", at(700), undefined],
    ["拡大率の端数の誤差は 1 とみなす", at(500, 0, 1.01), typing],
  ] as const)("%s", (_, viewport, expected) => {
    expect(keyboardInsets(viewport, undefined)).toStrictEqual(expected);
  });

  it.each([
    ["入力中でないときに拡大しても、入力中にしない", at(400, 0, 2), undefined, undefined],
    ["入力中に拡大すると、直前の値を使い続ける", at(250, 80, 2), typing, typing],
    ["拡大したままキーボードを閉じると終える", at(400, 0, 2), typing, undefined],
  ] as const)("%s", (_, viewport, last, expected) => {
    expect(keyboardInsets(viewport, last)).toStrictEqual(expected);
  });
});
