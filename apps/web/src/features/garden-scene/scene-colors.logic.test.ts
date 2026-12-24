import { Color } from "three";
import { describe, expect, it } from "vitest";
import {
  INK_DEFAULT_COLORS,
  INK_SEASON_PALETTES,
  INK_TIME_PALETTES,
  SEASON_FALLS,
  SEASON_LEAVES,
  TIME_PALETTES,
  mixHex,
  mixSrgbHex,
  parseHexRgb,
  scenePalette,
} from "./scene-colors.logic";
import type { TimeOfDay } from "../../domain/season";
import { present } from "../../shared/lib/present.logic";

/** WCAG 2.2 の相対輝度。three の Color は、16 進数を sRGB から線形に直して持つ */
const luminance = (hex: string) => {
  const c = new Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};
const contrast = (a: string, b: string) =>
  (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

describe("mixHex", () => {
  it.each([
    ["#e9e3d4", "#ffffff", 0.55],
    ["#72805a", "#ffffff", 0.6],
    ["#a83c26", "#10151c", 0.3],
    ["#40543a", "#586c45", 0.5],
    ["#000000", "#0a0a0a", 0.5],
  ])("%s と %s を %s で混ぜると、three の Color.lerp と同じ色になる", (a, b, k) => {
    expect(mixHex(a, b, k)).toBe("#" + new Color(a).lerp(new Color(b), k).getHexString());
  });
});

describe("scenePalette", () => {
  it("秋の昼は、昼の表の色と秋の葉をそのまま使う", () => {
    expect(scenePalette("day", "autumn")).toStrictEqual({
      ...TIME_PALETTES.day,
      mossSpeck: TIME_PALETTES.day.mossDark,
      leaf: SEASON_LEAVES.autumn,
      fall: { ...SEASON_FALLS.autumn, additive: false },
    });
  });

  it("冬は、季節の木の葉を描かず、白砂と苔に雪の色を混ぜ、苔に雪を散らす", () => {
    const { sand, moss, mossSpeck, leaf } = scenePalette("day", "winter");
    expect({ sand, moss, mossSpeck, leaf }).toStrictEqual({
      sand: mixHex(TIME_PALETTES.day.sand, "#ffffff", 0.55),
      moss: mixHex(TIME_PALETTES.day.moss, "#ffffff", 0.6),
      mossSpeck: "#ffffff",
      leaf: null,
    });
  });

  it("夜は、季節の木の葉の色に #10151c を 30% 混ぜる", () => {
    expect(scenePalette("night", "spring").leaf).toStrictEqual({
      shape: "petal",
      colors: present(SEASON_LEAVES.spring).colors.map((c) => mixHex(c, "#10151c", 0.3)),
    });
  });

  it("夜のほかの時間帯は、季節の木の葉の色を変えない", () => {
    expect(scenePalette("evening", "summer").leaf).toStrictEqual(SEASON_LEAVES.summer);
  });
});

describe("舞う物", () => {
  const seasons = ["spring", "autumn", "winter"] as const;
  const times = ["morning", "day", "evening", "night"] as const;
  it.each(
    seasons
      .flatMap((s) => times.map((t) => [s, t] as const))
      .filter(([s, t]) => s !== "winter" || t === "night"),
  )("%s の %s は、季節の表の舞う物を、加算で重ねずに出す", (season, t) => {
    expect(scenePalette(t, season).fall).toStrictEqual({
      ...SEASON_FALLS[season],
      additive: false,
    });
  });

  it.each(["morning", "day", "evening"] as const)(
    "冬の %s は、雪の色を #b4c0ce に、数を 220 に、大きさを 0.12 m にし、形は季節の表のままにする",
    (t) => {
      expect(scenePalette(t, "winter").fall).toStrictEqual({
        shape: SEASON_FALLS.winter.shape,
        color: "#b4c0ce",
        count: 220,
        size: 0.12,
        additive: false,
      });
    },
  );

  it.each(["morning", "day"] as const)("夏の %s は、蛍を出さない", (t) => {
    expect(scenePalette(t, "summer").fall).toBeNull();
  });

  it.each([
    ["evening", false, 1],
    ["night", true, 0.7],
  ] as const)(
    "夏の %s は、蛍を出し、加算で重ねるかは %s で、大きさを %s 倍にする",
    (t, additive, k) => {
      expect(scenePalette(t, "summer").fall).toStrictEqual({
        ...SEASON_FALLS.summer,
        size: SEASON_FALLS.summer.size * k,
        additive,
      });
    },
  );
});

describe("和紙の字の色", () => {
  const times: readonly TimeOfDay[] = ["morning", "day", "evening", "night"];

  // 和紙の色はテーマに依らないので、4 つの時間帯で、2 つのテーマとの組み合わせの 8 通りを覆う
  it.each(times)("%s の和紙の字の色は、和紙の地に対して 4.5:1 以上である", (t) => {
    expect(contrast(TIME_PALETTES[t].text, TIME_PALETTES[t].paper)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("parseHexRgb と mixSrgbHex", () => {
  it("3 桁と 6 桁の 16 進文字列を 0〜1 の RGB 成分へ変換する", () => {
    expect(parseHexRgb("#fff")).toStrictEqual([1, 1, 1]);
    expect(parseHexRgb("000")).toStrictEqual([0, 0, 0]);
    const [r, g, b] = parseHexRgb("#8040ff");
    expect(r).toBeCloseTo(128 / 255, 6);
    expect(g).toBeCloseTo(64 / 255, 6);
    expect(b).toBeCloseTo(1, 6);
  });

  it("sRGB 成分の線形補間を行い、0〜1 の範囲外は丸める", () => {
    expect(mixSrgbHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixSrgbHex("#204060", "#a080c0", 0)).toBe("#204060");
    expect(mixSrgbHex("#204060", "#a080c0", 1)).toBe("#a080c0");
    expect(mixSrgbHex("#000000", "#ffffff", 1.5)).toBe("#ffffff");
    expect(mixSrgbHex("#000000", "#ffffff", -0.5)).toBe("#000000");
  });

  it("墨の場面の既定色と時間帯・季節パレットが全組み合わせで定義されている", () => {
    expect(parseHexRgb(INK_DEFAULT_COLORS.paper)).toHaveLength(3);
    expect(Object.keys(INK_TIME_PALETTES).sort()).toStrictEqual([
      "day",
      "evening",
      "morning",
      "night",
    ]);
    expect(Object.keys(INK_SEASON_PALETTES).sort()).toStrictEqual([
      "autumn",
      "spring",
      "summer",
      "winter",
    ]);
  });
});
