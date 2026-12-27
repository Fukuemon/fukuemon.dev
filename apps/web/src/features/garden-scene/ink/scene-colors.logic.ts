// 場面の色の表。場面のほかでは使わないので、デザインシステムのトークンの対象の外に置く。
// 色の値は、このファイルのほかに書かない。check:raw-values は、このファイルとそのテストを対象から外す。
import type { Season, TimeOfDay } from "../../../domain/season";
import { present } from "../../../shared/lib/present.logic";

/** canvas に描く、色を持たない形の塗り。テクスチャの色は、材質の色で付ける */
export const SHAPE_FILL = "#ffffff";
/** 葉アトラスのにじみ（wash）タイルの放射グラデーション */
export const WASH_ATLAS_STOPS: readonly (readonly [number, string])[] = [
  [0, "rgba(255, 255, 255, 0.17)"],
  [0.75, "rgba(255, 255, 255, 0.12)"],
  [1, "rgba(255, 255, 255, 0)"],
];

/** 葉アトラスの点（dot）タイルの放射グラデーション。蛍、灯籠の光、雪に使う */
export const DOT_ATLAS_STOPS: readonly (readonly [number, string])[] = [
  [0, "rgba(255, 255, 255, 1)"],
  [0.45, "rgba(255, 255, 255, 1)"],
  [1, "rgba(255, 255, 255, 0)"],
];

/** 墨の材質の共通 uniform の既定色 */
export const INK_DEFAULT_COLORS = {
  paper: "#fbfaf4",
  ink: "#1c1a19",
  mist: "#f7f5ee",
  white: "#ffffff",
  solidTint: "#000000",
} as const;

/** 墨の場面の時間帯ごとの色と光の組 */
export type InkTimePalette = Readonly<{
  paper: string;
  mist: string;
  ink: string;
  white: string;
  sun: readonly [number, number, number];
  /** 地平の近くの空に差す色 */
  glow: string;
  /** glow の強さ（0〜1） */
  glowAlpha: number;
  /** 空の日か月。方位と高さは角度（ラジアン）、半径は見かけの角度。昼は null */
  orb: Readonly<{ azimuth: number; elevation: number; radius: number; color: string }> | null;
  /** 夜は 1。空の上の墨を濃くする */
  dark: number;
}>;

/** 墨の場面の時間帯ごとの色 */
export const INK_TIME_PALETTES: Readonly<Record<TimeOfDay, InkTimePalette>> = {
  morning: {
    paper: "#faf3e5",
    mist: "#f9eedd",
    ink: "#2b2522",
    white: "#fffdf8",
    sun: [0.62, 0.5, -0.45],
    glow: "#f3c48e",
    glowAlpha: 0.5,
    orb: { azimuth: 0.36, elevation: 0.2, radius: 0.032, color: "#ec9f62" },
    dark: 0,
  },
  day: {
    paper: "#fbfaf4",
    mist: "#f8f6ef",
    ink: "#1c1a19",
    white: "#ffffff",
    sun: [-0.5, 0.75, 0.42],
    glow: "#e4e6e2",
    glowAlpha: 0.25,
    orb: null,
    dark: 0,
  },
  evening: {
    paper: "#f5e2ca",
    mist: "#f1d3b1",
    ink: "#2c1e1d",
    white: "#fdf3e6",
    sun: [-0.75, 0.35, -0.3],
    glow: "#dc7f4f",
    glowAlpha: 0.6,
    orb: { azimuth: -0.1, elevation: 0.17, radius: 0.05, color: "#c64a2a" },
    dark: 0,
  },
  night: {
    paper: "#4a566b",
    mist: "#3a465b",
    ink: "#0b0f17",
    white: "#c9d2e0",
    sun: [-0.4, 0.8, 0.3],
    glow: "#5d6c86",
    glowAlpha: 0.35,
    orb: { azimuth: -0.2, elevation: 0.33, radius: 0.036, color: "#f1ead2" },
    dark: 1,
  },
};

/** 墨の場面の季節ごとの葉・松・苔の色と、木と地面に使う葉の形 */
export type InkSeasonPalette = Readonly<{
  leaf: readonly string[];
  pine: string;
  moss: string;
  /** 落葉樹の葉のタイル。冬は null で枝だけにする */
  tiles:
    | readonly ["sakura0", "sakura1"]
    | readonly ["momiji0", "momiji1"]
    | readonly ["green0", "green1"]
    | null;
  /** 地面に散る物のタイル。無い季節は null */
  ground: "petal" | "leaf" | null;
  /** 上から舞う物。大きさは m、speed は落ちる速さ（m/s）の基準。夏は null で、蛍を別に出す */
  fall: Readonly<{
    tile: "petal" | "leaf" | "dot";
    color: string;
    count: number;
    size: number;
    speed: number;
  }> | null;
}>;

/** 墨の場面の季節ごとの色 */
export const INK_SEASON_PALETTES: Readonly<Record<Season, InkSeasonPalette>> = {
  spring: {
    leaf: ["#dd8ea2", "#e7a9b8", "#f0c8d1"],
    pine: "#33473a",
    moss: "#7f9464",
    tiles: ["sakura0", "sakura1"],
    ground: "petal",
    fall: { tile: "petal", color: "#dd8da2", count: 90, size: 0.085, speed: 0.5 },
  },
  summer: {
    leaf: ["#4d6b45", "#648555", "#3c5a41"],
    pine: "#2b4737",
    moss: "#5f8350",
    tiles: ["green0", "green1"],
    ground: null,
    fall: null,
  },
  autumn: {
    leaf: ["#ad3a24", "#c75c2e", "#d2883a"],
    pine: "#39463a",
    moss: "#8b8a55",
    tiles: ["momiji0", "momiji1"],
    ground: "leaf",
    fall: { tile: "leaf", color: "#b2432a", count: 60, size: 0.12, speed: 0.42 },
  },
  winter: {
    leaf: [],
    pine: "#36423e",
    moss: "#a9ada6",
    tiles: null,
    ground: null,
    fall: { tile: "dot", color: "#ffffff", count: 240, size: 0.055, speed: 0.62 },
  },
};

/** 墨の場面の景物の色 */
export const INK_PLANT_COLORS = {
  lampLit: "#f5cf82",
  lampGlow: "#f3c873",
  susuki: "#b39a6a",
  reed: "#4b7450",
  iris: "#5d5fa0",
  lotusLeaf: "#5f8a62",
  lotusFlower: "#e2a0b2",
  snowNight: "#e8edf5",
  fireflyNight: "#eaf59a",
  fireflyEvening: "#d9c94e",
} as const;

/** 遠景の山並みに差す季節の淡彩 */
export type InkMountainTint = Readonly<{
  color: string;
  alpha: number;
}>;

/** 墨の場面の遠景の山並みに差す季節ごとの色と強さ */
export const INK_MOUNTAIN_TINTS: Readonly<Record<Season, InkMountainTint>> = {
  spring: { color: "#d99aa6", alpha: 0.1 },
  summer: { color: "#5f7f6a", alpha: 0.3 },
  autumn: { color: "#a9583a", alpha: 0.26 },
  winter: { color: "#8d99a6", alpha: 0.1 },
};

/** 墨の場面の池の水面に差す淡彩の色 */
export const INK_WATER_COLOR = "#7f9ca0";

/** 墨の場面の鯉 6 匹の、地の色と模様の色の組 */
export const INK_KOI_COLORS: readonly (readonly [base: string, patch: string])[] = [
  ["#fbf6ec", "#cf4a2c"],
  ["#fbf6ec", "#d8562f"],
  ["#f4ead9", "#2b2826"],
  ["#d9853a", "#e3a24e"],
  ["#fbf6ec", "#c8432a"],
  ["#4a4643", "#2b2826"],
];

/** 地面の下絵マスク canvas を初期化する黒の塗り */
export const INK_MASK_BASE_FILL = "#000000";

const INK_MASK_CHANNELS = {
  r: "255,0,0",
  b: "0,0,255",
} as const;

/**
 * 地面の下絵マスク canvas で単一色成分へにじみを描く `rgba(...)` 文字列を返す。
 * @param channel 書き込む色成分（`r`: 苔、`b`: 池）
 * @param alpha 不透明度（0〜1）
 * @returns CSS の `rgba(...)` 文字列
 * @example
 * ```ts
 * inkChannelRgba("b", 0.8); // "rgba(0,0,255,0.8)"
 * ```
 */
export function inkChannelRgba(channel: keyof typeof INK_MASK_CHANNELS, alpha: number): string {
  return `rgba(${INK_MASK_CHANNELS[channel]},${alpha})`;
}

/**
 * 遠景の山並みシルエットを canvas へ描くための黒の `rgba(...)` 文字列を返す。
 * @param alpha 不透明度（0〜1）
 * @returns CSS の `rgba(0,0,0,...)` 文字列
 * @example
 * ```ts
 * inkBlackRgba(0.34); // "rgba(0,0,0,0.34)"
 * ```
 */
export function inkBlackRgba(alpha: number): string {
  return `rgba(0,0,0,${alpha})`;
}

const HEX_COLOR_RE = /^#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * 16 進の色文字列（`#rgb` または `#rrggbb`）を、0〜1 の RGB 成分の組へ変換する。
 * `ColorManagement.enabled = false` で描画する墨の場面で、sRGB の値を変換せずに渡すために使う。
 * 3 桁または 6 桁の 16 進文字列でないときは例外を投げる。
 * @param hex 16 進の色文字列（`#rgb` または `#rrggbb`）
 * @returns `[r, g, b]`（各要素は 0〜1）
 * @example
 * ```ts
 * parseHexRgb("#ffffff"); // [1, 1, 1]
 * ```
 */
export function parseHexRgb(hex: string): readonly [number, number, number] {
  if (!HEX_COLOR_RE.test(hex)) {
    throw new Error(`16 進の色文字列が不正です: ${hex}`);
  }
  const digits = hex.startsWith("#") ? hex.slice(1) : hex;
  if (digits.length === 3) {
    const r = Number.parseInt(present(digits[0]) + present(digits[0]), 16) / 255;
    const g = Number.parseInt(present(digits[1]) + present(digits[1]), 16) / 255;
    const b = Number.parseInt(present(digits[2]) + present(digits[2]), 16) / 255;
    return [r, g, b];
  }
  const r = Number.parseInt(digits.slice(0, 2), 16) / 255;
  const g = Number.parseInt(digits.slice(2, 4), 16) / 255;
  const b = Number.parseInt(digits.slice(4, 6), 16) / 255;
  return [r, g, b];
}

/**
 * 2 つの 16 進の色を sRGB の各成分ごとに線形補間する。
 * `ColorManagement.enabled = false` のときの three の `Color.lerp` と同じ計算にする。
 * @param a 混ぜ元の `#rrggbb`
 * @param b 混ぜ先の `#rrggbb`
 * @param ratio 混ぜる割合（0〜1）
 * @returns 混ぜた `#rrggbb`
 * @example
 * ```ts
 * mixSrgbHex("#000000", "#ffffff", 0.5); // "#808080"
 * ```
 */
export function mixSrgbHex(a: string, b: string, ratio: number): string {
  const ca = parseHexRgb(a);
  const cb = parseHexRgb(b);
  const channel = (i: 0 | 1 | 2) =>
    Math.round(Math.min(1, Math.max(0, ca[i] + (cb[i] - ca[i]) * ratio)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/**
 * 庭の本文の後ろの余白の色と、その上の文字の色。
 * 夜の余白は、場面の紙の色より暗くして、明るい文字を読めるようにする。
 */
export const SCROLL_TEXT_COLORS: Readonly<
  Record<TimeOfDay, Readonly<{ margin: string; text: string; sub: string }>>
> = {
  morning: { margin: INK_TIME_PALETTES.morning.paper, text: "#2b2522", sub: "#4a4644" },
  day: { margin: INK_TIME_PALETTES.day.paper, text: "#1c1a19", sub: "#4a4644" },
  evening: { margin: INK_TIME_PALETTES.evening.paper, text: "#2c1e1d", sub: "#4d3a35" },
  night: { margin: "#3d4a62", text: "#f4f1ea", sub: "#d3d9e2" },
};
