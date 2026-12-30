import { Color } from "three";
import { describe, expect, it } from "vitest";
import {
  INK_DEFAULT_COLORS,
  INK_KOI_COLORS,
  INK_MASK_BASE_FILL,
  INK_MOUNTAIN_TINTS,
  INK_SEASON_PALETTES,
  INK_TIME_PALETTES,
  INK_WATER_COLOR,
  SCROLL_TEXT_COLORS,
  inkBlackRgba,
  inkChannelRgba,
  mixSrgbHex,
  parseHexRgb,
} from "./scene-colors.logic";

/** WCAG 2.2 の相対輝度。three の Color は、16 進数を sRGB から線形に直して持つ */
const luminance = (hex: string) => {
  const c = new Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};
const contrast = (a: string, b: string) =>
  (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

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

  it.each(["", "oops", "#12", "#12345", "#1234567", "#gggggg", "##ffffff", "#fff "])(
    "parseHexRgb は不正な色文字列 %j で例外を投げる",
    (invalid) => {
      expect(() => parseHexRgb(invalid)).toThrow();
    },
  );

  it("mixSrgbHex は不正な色文字列を受け取ると例外を投げる", () => {
    expect(() => mixSrgbHex("oops", "#ffffff", 0.5)).toThrow();
    expect(() => mixSrgbHex("#ffffff", "oops", 0.5)).toThrow();
  });

  it("墨の場面の全色文字列が #rrggbb 形式である", () => {
    const hex6 = /^#[0-9a-f]{6}$/;
    for (const color of Object.values(INK_DEFAULT_COLORS)) {
      expect(color).toMatch(hex6);
    }
    for (const palette of Object.values(INK_TIME_PALETTES)) {
      for (const color of [palette.paper, palette.mist, palette.ink, palette.white]) {
        expect(color).toMatch(hex6);
      }
    }
    for (const palette of Object.values(INK_SEASON_PALETTES)) {
      for (const color of [...palette.leaf, palette.pine, palette.moss]) {
        expect(color).toMatch(hex6);
      }
    }
    for (const tint of Object.values(INK_MOUNTAIN_TINTS)) {
      expect(tint.color).toMatch(hex6);
      expect(tint.alpha).toBeGreaterThan(0);
      expect(tint.alpha).toBeLessThanOrEqual(1);
    }
    expect(INK_WATER_COLOR).toMatch(hex6);
    expect(INK_MASK_BASE_FILL).toMatch(hex6);
    expect(inkChannelRgba("r", 1)).toBe("rgba(255,0,0,1)");
    expect(inkChannelRgba("b", 0.8)).toBe("rgba(0,0,255,0.8)");
    expect(inkBlackRgba(0.34)).toBe("rgba(0,0,0,0.34)");
  });
});

describe("新しい庭の文字の色", () => {
  it.each(["morning", "day", "evening", "night"] as const)(
    "%s の文字の色は、余白の色に対して 4.5:1 以上である",
    (time) => {
      const { margin, text, sub } = SCROLL_TEXT_COLORS[time];
      expect(contrast(text, margin)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(sub, margin)).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe("鯉の配色", () => {
  it("鯉 6 匹分の組が、すべて 6 桁の 16 進の色である", () => {
    const valid = INK_KOI_COLORS.filter((pair) => pair.every((c) => /^#[0-9a-f]{6}$/.test(c)));

    expect(valid).toHaveLength(6);
  });
});
