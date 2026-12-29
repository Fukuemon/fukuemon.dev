import { describe, expect, it } from "vite-plus/test";

import { keyboardInsets } from "./keyboard";

const at = (height: number, offsetTop = 0, scale = 1) => ({
  layoutHeight: 800,
  layoutWidth: 390,
  height,
  offsetTop,
  scale,
});

const typing = { covered: 300, bottom: 300, top: 0, layoutWidth: 390, rotated: false };

describe("画面のキーボードで入力しているかと面の位置", () => {
  it.each([
    ["見えている領域が低くなった分", at(500), typing],
    [
      "上端の位置は、覆う高さから引かず、下端の位置から引く",
      at(500, 100),
      { ...typing, bottom: 200, top: 100 },
    ],
    ["下端の位置は負にしない", at(500, 350), { ...typing, bottom: 0, top: 350 }],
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

/** 390×844 で入力中の値と、そのまま拡大して 844×390 に回した後の実測値 */
const portrait = { covered: 400, bottom: 300, top: 100, layoutWidth: 390, rotated: false };
const turned = (layoutHeight: number, layoutWidth: number, height: number, offsetTop = 0) => ({
  layoutHeight,
  layoutWidth,
  height,
  offsetTop,
  scale: 2,
});
const fitted = { covered: 180, bottom: 180, top: 0, layoutWidth: 390, rotated: true };

describe("拡大中に端末を回したときの値", () => {
  it.each([
    ["幅が変わると、回した後の高さに合わせる", turned(390, 844, 105), portrait, fitted],
    ["高さだけが変わると、直前の値を使い続ける", turned(390, 390, 105), portrait, portrait],
    ["どちらも変わらないと、直前の値を使い続ける", turned(844, 390, 222), portrait, portrait],
    ["回した後は、offsetTop が動いても上端を 0 にする", turned(390, 844, 105, 80), fitted, fitted],
    ["回した後にキーボードを閉じると終える", turned(390, 844, 195), fitted, undefined],
    ["innerHeight だけが先に届くと、差が負でも終えない", turned(390, 390, 222), portrait, portrait],
    ["幅も先に届いて差が負でも終えない", turned(390, 844, 222), portrait, portrait],
    [
      "丸めの誤差の負の値は、キーボードが閉じたとみなす",
      turned(390, 844, 195.5),
      fitted,
      undefined,
    ],
  ] as const)("%s", (_, viewport, last, expected) => {
    expect(keyboardInsets(viewport, last)).toStrictEqual(expected);
  });

  it.each([
    ["height が innerHeight より先", [turned(844, 844, 105), turned(390, 844, 105)]],
    ["innerHeight が height より先", [turned(390, 844, 222), turned(390, 844, 105)]],
    ["拡大率が最後", [{ ...turned(390, 844, 105), scale: 1.5 }, turned(390, 844, 105)]],
  ])("%s に届いても、最後は回した後の高さに合う", (_, steps) => {
    let insets: ReturnType<typeof keyboardInsets> = portrait;
    for (const step of steps) {
      insets = keyboardInsets(step, insets);
      expect(insets).toBeDefined();
    }
    expect(insets).toStrictEqual(fitted);
  });
});
