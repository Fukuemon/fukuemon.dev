// 場面の色の表。場面のほかでは使わないので、デザインシステムのトークンの対象の外に置く。
// 色の値は、このファイルのほかに書かない。check:raw-values は、このファイルとそのテストを対象から外す。
import type { Season, TimeOfDay } from "../../domain/season";
import { present } from "../../shared/lib/present.logic";

/** 空に描く日か月。位置と半径は、設計の画面（1600 × 900）の px */
type Orb = {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly color: string;
  readonly glow: number;
};

export type TimePalette = {
  readonly skyTop: string;
  readonly sky: string;
  readonly mist: string;
  readonly far: string;
  readonly sand: string;
  readonly rake: string;
  readonly earth: string;
  readonly moss: string;
  readonly mossDark: string;
  readonly stone: string;
  readonly bark: string;
  readonly pine: string;
  readonly pineLight: string;
  readonly wood: string;
  readonly woodLight: string;
  readonly plaster: string;
  readonly roof: string;
  readonly lamp: string;
  readonly paper: string;
  readonly water: string;
  readonly text: string;
  readonly textMist: string;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly sun: string;
  readonly sunI: number;
  readonly hemiI: number;
  readonly sunPos: readonly [number, number, number];
  readonly lampOn: number;
  readonly orb: Orb | null;
};

const DAY: TimePalette = {
  skyTop: "#cfd8d6",
  sky: "#ece8dc",
  mist: "#ebe7db",
  far: "#8f9b95",
  sand: "#e9e3d4",
  rake: "#cdc4ae",
  earth: "#ddd4bf",
  moss: "#72805a",
  mossDark: "#596843",
  stone: "#8d897f",
  bark: "#4a3b2e",
  pine: "#40543a",
  pineLight: "#586c45",
  wood: "#4d3d2f",
  woodLight: "#8a7257",
  plaster: "#eee8da",
  roof: "#45413d",
  lamp: "#ecd08f",
  paper: "#f6f2e7",
  water: "#8fb4b0",
  text: "#1a1714",
  textMist: "rgba(251, 249, 243, 0.95)",
  hemiSky: "#f6f2e8",
  hemiGround: "#7b785e",
  sun: "#fff1d8",
  sunI: 2.4,
  hemiI: 1.5,
  sunPos: [-8, 12, 6],
  lampOn: 0.3,
  orb: null,
};

/** 時間帯ごとの場面の色と光 */
export const TIME_PALETTES: Readonly<Record<TimeOfDay, TimePalette>> = {
  morning: {
    ...DAY,
    skyTop: "#d9dbd6",
    sky: "#f5e8d4",
    mist: "#f3eadc",
    far: "#a09f97",
    sun: "#ffe0b0",
    sunI: 2.0,
    hemiI: 1.45,
    sunPos: [10, 6, -5],
    orb: { x: 1170, y: 230, r: 30, color: "#f1cf8e", glow: 0.5 },
  },
  day: DAY,
  evening: {
    ...DAY,
    skyTop: "#c2bbbd",
    sky: "#edcfae",
    mist: "#ead3ba",
    far: "#9a8c88",
    sand: "#e6dac6",
    plaster: "#ecdfca",
    sun: "#ffb37a",
    sunI: 2.2,
    hemiI: 1.25,
    sunPos: [-11, 4.5, -3],
    lampOn: 0.8,
    orb: { x: 330, y: 250, r: 40, color: "#d5683f", glow: 0.45 },
  },
  night: {
    skyTop: "#0c121c",
    sky: "#1f3858",
    mist: "#22324a",
    far: "#34475f",
    sand: "#6a7078",
    rake: "#565c64",
    earth: "#5b5f63",
    moss: "#2c3724",
    mossDark: "#1f2819",
    stone: "#4f545a",
    bark: "#1e1813",
    pine: "#24342a",
    pineLight: "#31453a",
    wood: "#17110c",
    woodLight: "#3a2e22",
    plaster: "#5d5a55",
    roof: "#101216",
    lamp: "#ecd08f",
    paper: "#2b303b",
    water: "#27405e",
    text: "#f4f1ea",
    textMist: "rgba(18, 24, 34, 0.92)",
    hemiSky: "#8ea4c6",
    hemiGround: "#1a1f17",
    sun: "#a9bce6",
    sunI: 1.5,
    hemiI: 2.3,
    sunPos: [-6, 12, 5],
    lampOn: 1,
    orb: { x: 640, y: 150, r: 34, color: "#ecd08f", glow: 0.55 },
  },
};

export type LeafShape = "petal" | "momiji";

/** 季節の木の葉。冬は葉を描かず、枝だけにする */
export const SEASON_LEAVES: Readonly<
  Record<Season, { readonly colors: readonly string[]; readonly shape: LeafShape } | null>
> = {
  spring: { colors: ["#e3a5b6", "#f0c4cf", "#f6dbe1"], shape: "petal" },
  summer: { colors: ["#56743d", "#6f8d4e", "#88a262"], shape: "momiji" },
  autumn: { colors: ["#a83c26", "#c65a2e", "#d98a3c"], shape: "momiji" },
  winter: null,
};

/** 舞う物の形。glow は蛍の光、flake は雪 */
export type FallShape = LeafShape | "glow" | "flake";

export type SeasonFall = {
  readonly color: string;
  readonly shape: FallShape;
  readonly count: number;
  /** 1 つの大きさ（m）。物ごとに 0.6〜1.3 倍に散らす */
  readonly size: number;
};

/** 季節ごとの舞う物 */
export const SEASON_FALLS: Readonly<Record<Season, SeasonFall>> = {
  spring: { color: "#e08aa3", shape: "petal", count: 120, size: 0.16 },
  summer: { color: "#e9f58a", shape: "glow", count: 34, size: 0.42 },
  autumn: { color: "#9a3420", shape: "momiji", count: 90, size: 0.17 },
  winter: { color: "#d6dde6", shape: "flake", count: 110, size: 0.08 },
};

/**
 * 冬の朝、昼、夕の雪。白砂と空が明るく、季節の表の雪が見分けられないので、色を濃くし、数と大きさを増やす。
 * 夜は白砂と空が暗く、季節の表の雪が見えるので使わない。
 */
const WINTER_DAYTIME_FALL: Pick<SeasonFall, "color" | "count" | "size"> = {
  color: "#b4c0ce",
  count: 220,
  size: 0.12,
};

/** canvas に描く、色を持たない形の塗り。テクスチャの色は、材質の色で付ける */
export const SHAPE_FILL = "#ffffff";
/** canvas のグラデーションの、透明の端 */
export const CLEAR = "rgba(0, 0, 0, 0)";
/** 蛍の光の、中心から外への色の段。色は材質の色で付ける */
export const GLOW_STOPS: readonly (readonly [number, string])[] = [
  [0, "rgba(255, 255, 255, 1)"],
  [0.25, "rgba(255, 255, 255, 0.5)"],
  [1, "rgba(255, 255, 255, 0)"],
];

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

const SNOW = "#ffffff";
const NIGHT_LEAF = "#10151c";
/** 夜の蛍は加算で重ねて明るくなるので、光の輪を小さくする倍率 */
const NIGHT_GLOW_SIZE = 0.7;

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const channels = (hex: string) =>
  [1, 3, 5].map((i) => toLinear(Number.parseInt(hex.slice(i, i + 2), 16) / 255));

/**
 * 2 つの 16 進の色を、k の割合で混ぜる。three の Color.lerp と同じく、リニアの色空間で混ぜる。
 * @param a `#rrggbb`
 * @param b `#rrggbb`
 */
export function mixHex(a: string, b: string, k: number): string {
  const ca = channels(a);
  const cb = channels(b);
  return (
    "#" +
    ca
      .map((v, i) => {
        const s = toSrgb(v + (present(cb[i]) - v) * k);
        return Math.round(Math.min(1, Math.max(0, s)) * 255)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

/** 時間帯で決めた舞う物。additive が true のときは、加算で重ねて光らせる */
export type ScenePaletteFall = SeasonFall & { readonly additive: boolean };

/** 時間帯の表と季節の表を掛け合わせた、場面の色 */
export type ScenePalette = TimePalette & {
  /** 季節の木の葉。冬は null */
  readonly leaf: { readonly colors: readonly string[]; readonly shape: LeafShape } | null;
  /** 苔の暗い所に散らす色。冬は雪の色にする */
  readonly mossSpeck: string;
  /** 舞う物。夏の朝と昼は null */
  readonly fall: ScenePaletteFall | null;
};

/**
 * 時間帯と季節から、場面の色を決める。
 * 冬は白砂と苔に雪の色を混ぜ、夜は季節の木の葉を暗くする。
 * 夏の蛍は夕と夜だけに出し、夜は加算で重ねて光らせる。冬の朝、昼、夕は、雪の色を濃くし、数と大きさを増やす。
 */
export function scenePalette(time: TimeOfDay, season: Season): ScenePalette {
  const c = TIME_PALETTES[time];
  const leaf = SEASON_LEAVES[season];
  const winter = season === "winter";
  const fall = SEASON_FALLS[season];
  const glow = fall.shape === "glow";
  return {
    ...c,
    sand: winter ? mixHex(c.sand, SNOW, 0.55) : c.sand,
    moss: winter ? mixHex(c.moss, SNOW, 0.6) : c.moss,
    mossSpeck: winter ? SNOW : c.mossDark,
    fall:
      glow && (time === "morning" || time === "day")
        ? null
        : glow && time === "night"
          ? { ...fall, size: fall.size * NIGHT_GLOW_SIZE, additive: true }
          : winter && time !== "night"
            ? { ...fall, ...WINTER_DAYTIME_FALL, additive: false }
            : { ...fall, additive: false },
    leaf: leaf && {
      shape: leaf.shape,
      colors: time === "night" ? leaf.colors.map((x) => mixHex(x, NIGHT_LEAF, 0.3)) : leaf.colors,
    },
  };
}

/**
 * 新しい庭の、本文の後ろの余白の色と、その上の文字の色。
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
