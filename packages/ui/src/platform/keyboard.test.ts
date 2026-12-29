import { describe, expect, it } from "vite-plus/test";

import { keyboardInsets, placedInsets } from "./keyboard";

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
    ["拡大したままキーボードを閉じても、知らせの直後は終えない", at(400, 0, 2), typing, typing],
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

describe("拡大中に閉じたと判定してよいとき", () => {
  it("直前の値を捨てて終える", () => {
    expect(keyboardInsets(at(400, 0, 2), typing, true)).toBeUndefined();
  });
});

describe("拡大中に端末を回したときの値", () => {
  it.each([
    ["幅が変わると、回した後の高さに合わせる", turned(390, 844, 105), portrait, fitted],
    ["高さだけが変わると、直前の値を使い続ける", turned(390, 390, 105), portrait, portrait],
    ["どちらも変わらないと、直前の値を使い続ける", turned(844, 390, 222), portrait, portrait],
    ["回した後は、offsetTop が動いても上端を 0 にする", turned(390, 844, 105, 80), fitted, fitted],
    [
      "回した後にキーボードを閉じても、知らせの直後は終えない",
      turned(390, 844, 195),
      fitted,
      fitted,
    ],
    ["innerHeight だけが先に届くと、差が負でも終えない", turned(390, 390, 222), portrait, portrait],
    ["幅も先に届いて差が負でも終えない", turned(390, 844, 222), portrait, portrait],
  ] as const)("%s", (_, viewport, last, expected) => {
    expect(keyboardInsets(viewport, last)).toStrictEqual(expected);
  });

  it.each([
    ["閉じたときの 0", turned(390, 844, 195)],
    ["丸めの誤差の負の値", turned(390, 844, 195.5)],
  ])("%s は、判定してよいときに終える", (_, viewport) => {
    expect(keyboardInsets(viewport, fitted, true)).toBeUndefined();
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

/** 390×664 と 664×390 の、倍率 2 の実測値 */
const metrics = (layoutHeight: number, layoutWidth: number, height: number) => ({
  layoutHeight,
  layoutWidth,
  height,
  offsetTop: 0,
  scale: 2,
});
const upright = { covered: 300, bottom: 300, top: 0, layoutWidth: 390, rotated: false };
const sideways = { covered: 180, bottom: 180, top: 0, layoutWidth: 664, rotated: false };
const toSideways = { ...upright, covered: 180, bottom: 180, rotated: true };
const toUpright = { ...sideways, covered: 300, bottom: 300, rotated: true };

type Step = readonly [
  viewport: ReturnType<typeof metrics>,
  expected: ReturnType<typeof keyboardInsets>,
  mayClose?: boolean,
];

describe("拡大中に回す途中の知らせの順", () => {
  it.each<[string, NonNullable<ReturnType<typeof keyboardInsets>>, Step[]]>([
    [
      "window の resize が先",
      upright,
      [
        [metrics(390, 664, 182), upright],
        [metrics(390, 664, 105), toSideways],
      ],
    ],
    [
      "visualViewport の resize が先",
      upright,
      [
        [metrics(664, 390, 105), upright],
        [metrics(390, 664, 105), toSideways],
      ],
    ],
    [
      "逆向きで window の resize が先",
      sideways,
      [
        [metrics(664, 390, 105), { ...sideways, covered: 454, bottom: 454, rotated: true }],
        [metrics(664, 390, 182), toUpright],
      ],
    ],
    [
      "逆向きで visualViewport の resize が先",
      sideways,
      [
        [metrics(390, 664, 182), sideways],
        [metrics(664, 390, 182), toUpright],
      ],
    ],
    [
      "回した後にキーボードを閉じる",
      upright,
      [
        [metrics(390, 664, 182), upright],
        [metrics(390, 664, 105), toSideways],
        [metrics(390, 664, 195), toSideways],
        [metrics(390, 664, 195), undefined, true],
      ],
    ],
    [
      "回す途中で閉じて window の resize が最後",
      upright,
      [
        [metrics(664, 390, 195), upright],
        [metrics(390, 664, 195), upright],
        [metrics(390, 664, 195), undefined, true],
      ],
    ],
  ])("%s でも、各段階の値が合う", (_, start, steps) => {
    let insets: ReturnType<typeof keyboardInsets> = start;
    for (const [viewport, expected, mayClose] of steps) {
      insets = keyboardInsets(viewport, insets, mayClose);
      expect(insets).toStrictEqual(expected);
    }
  });
});

describe("直前の値を保っている間に置く値", () => {
  const held = { covered: 400, bottom: 300, top: 100, layoutWidth: 390, rotated: false };

  it.each([
    ["覆う高さが大きすぎると、面の高さを残す", 390, { ...held, covered: 270, bottom: 270, top: 0 }],
    ["覆う高さが表示領域より低ければ、そのままにする", 844, held],
    ["表示領域がとても低くても、負にしない", 100, { ...held, covered: 0, bottom: 0, top: 0 }],
  ] as const)("%s", (_, layoutHeight, expected) => {
    expect(placedInsets(held, layoutHeight)).toStrictEqual(expected);
  });
});
