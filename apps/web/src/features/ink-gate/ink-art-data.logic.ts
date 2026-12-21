import type { Vec2 } from "../../domain/layout";
import type { StrokeOptions } from "./stroke.logic";

/**
 * 墨の絵の乱数の種。
 * このファイルは、立体の配置から投影せずに、設計の画面（DESIGN の px）に直接置く線の座標を持つ。座標を変えると、それより後の線の乱数の位置も変わる。
 */
export const INK_SEED = 7;

/** 飛び石の楕円の縦横の比に使う、最初のカメラの焦点距離（px）の丸めた値。計算した値（約 1060.1）に替えると出力が変わる */
export const STEP_FOCAL = 1060;

/** 手前の石。[中心 x, 下端 y, 幅, 高さ, 描き始める時刻（ms）]。この順に描く */
export const INK_STONES: readonly (readonly [number, number, number, number, number])[] = [
  [330, 729, 190, 112, 1350],
  [213, 731, 80, 42, 1560],
];

/** 近景の松の幹。太い線、細い線の順に描く */
export const PINE_TRUNK: readonly { readonly pts: readonly Vec2[]; readonly o: StrokeOptions }[] = [
  {
    pts: [
      [1690, 520],
      [1612, 430],
      [1560, 330],
      [1522, 240],
      [1500, 150],
    ],
    o: { w: 30, a: 0.8, dry: 0.5, t0: 2500, dur: 520, tin: 0.02 },
  },
  {
    pts: [
      [1700, 500],
      [1626, 420],
      [1576, 322],
      [1538, 236],
    ],
    o: { w: 9, a: 0.85, dry: 0.35, t0: 2620, dur: 460, tin: 0.02 },
  },
];

/** 近景の松の枝。`Brush.branch` の引数（点の列、太さ、描き始める時刻、描く時間、葉の数、葉の半径）。この順に描く */
export const PINE_BRANCHES: readonly (readonly [
  readonly Vec2[],
  number,
  number,
  number,
  number,
  number,
])[] = [
  [
    [
      [1508, 160],
      [1400, 104],
      [1262, 72],
      [1120, 70],
      [1000, 96],
    ],
    11,
    2850,
    480,
    6,
    50,
  ],
  [
    [
      [1548, 322],
      [1470, 312],
      [1392, 328],
      [1330, 362],
    ],
    7,
    3120,
    380,
    3,
    44,
  ],
];

/** 塀の向こうと門の奥の木を描き始める時刻（ms）。近景の松を描いた後にする */
export const TREES_T0 = 3500;
