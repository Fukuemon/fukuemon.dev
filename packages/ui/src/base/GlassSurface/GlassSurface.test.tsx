import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser/context";

import { setEmulatedMedia } from "../../test/forced-colors";
import { tokenColor } from "../../test/token-color";
import { GlassSurface } from "./GlassSurface";
import { glassSurfaceClassName } from "./glass-surface-class-name";

type Rgba = readonly [r: number, g: number, b: number, a: number];
type Rgb = readonly [r: number, g: number, b: number];

const BLACK_RGB: Rgb = [0, 0, 0];
const WHITE_RGB: Rgb = [255, 255, 255];

function parseComputedColor(raw: string): Rgba {
  const numbers = raw.match(/[\d.]+/g);
  if (!numbers || (numbers.length !== 3 && numbers.length !== 4)) {
    throw new Error(`色の文字列を解析できない: ${raw}`);
  }
  const r = Number(numbers[0]);
  const g = Number(numbers[1]);
  const b = Number(numbers[2]);
  const a = numbers[3] === undefined ? 1 : Number(numbers[3]);
  return [r, g, b, a];
}

function alphaComposite(fg: Rgba, bg: Rgb): Rgb {
  const [fr, fgC, fb, alpha] = fg;
  const [br, bgC, bb] = bg;
  return [
    fr * alpha + br * (1 - alpha),
    fgC * alpha + bgC * (1 - alpha),
    fb * alpha + bb * (1 - alpha),
  ];
}

function relativeLuminance([r8, g8, b8]: Rgb): number {
  const linear = [r8, g8, b8].map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi = 0, lo = 0] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function collectCssRules(): CSSRule[] {
  const collected: CSSRule[] = [];
  const visit = (ruleList: CSSRuleList) => {
    for (const rule of Array.from(ruleList)) {
      collected.push(rule);
      if ("cssRules" in rule && rule.cssRules instanceof CSSRuleList) {
        visit(rule.cssRules);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    visit(rules);
  }
  return collected;
}

const GLASS_TEXT_TOKENS = [
  "text",
  "text-secondary",
  "primary",
  "primary-hover",
  "link",
  "link-visited",
  "link-external",
  "current-page",
  "danger",
  "warning",
  "success",
  "info",
] as const;

const GLASS_NON_TEXT_TOKENS = ["border-field", "focus"] as const;

describe("GlassSurface", () => {
  afterEach(async () => {
    delete document.documentElement.dataset["theme"];
    await setEmulatedMedia([
      { name: "prefers-contrast", value: "no-preference" },
      { name: "prefers-reduced-transparency", value: "no-preference" },
    ]);
  });

  it("React コンポーネントと Astro 向けクラス関数が同じクラス名とスタイルを共有する", () => {
    render(
      <>
        <GlassSurface data-testid="react" shape="pill">
          操作
        </GlassSurface>
        <div className={glassSurfaceClassName({ shape: "pill" })} data-testid="astro">
          操作
        </div>
      </>,
    );
    const reactEl = screen.getByTestId("react");
    const astroEl = screen.getByTestId("astro");
    expect(reactEl.className).toBe(astroEl.className);
    expect(getComputedStyle(reactEl).backdropFilter).toBe("blur(8px)");
    expect(getComputedStyle(reactEl).backdropFilter).not.toContain("saturate");
    expect(getComputedStyle(astroEl).backdropFilter).toBe("blur(8px)");
  });

  it("as で指定した HTML 要素を描画する", () => {
    render(
      <GlassSurface as="header" data-testid="header" shape="bar">
        帯
      </GlassSurface>,
    );
    expect(screen.getByTestId("header").tagName).toBe("HEADER");
  });

  it("shape ごとに指定された角丸を適用し、sheet は画面幅で切り替える", async () => {
    await page.viewport(375, 667);
    render(
      <>
        <GlassSurface data-testid="bar" shape="bar">
          bar
        </GlassSurface>
        <GlassSurface data-testid="pill" shape="pill">
          pill
        </GlassSurface>
        <GlassSurface data-testid="menu" shape="menu">
          menu
        </GlassSurface>
        <GlassSurface data-testid="sheet" shape="sheet">
          sheet
        </GlassSurface>
      </>,
    );

    expect(getComputedStyle(screen.getByTestId("bar")).borderRadius).toBe("0px");
    expect(getComputedStyle(screen.getByTestId("pill")).borderRadius).toBe("9999px");
    expect(getComputedStyle(screen.getByTestId("menu")).borderRadius).toBe("20px");

    const sheetMobile = getComputedStyle(screen.getByTestId("sheet"));
    expect({
      topLeft: sheetMobile.borderTopLeftRadius,
      topRight: sheetMobile.borderTopRightRadius,
      bottomLeft: sheetMobile.borderBottomLeftRadius,
      bottomRight: sheetMobile.borderBottomRightRadius,
    }).toStrictEqual({
      topLeft: "26px",
      topRight: "26px",
      bottomLeft: "0px",
      bottomRight: "0px",
    });

    await page.viewport(1024, 768);
    const sheetDesktop = getComputedStyle(screen.getByTestId("sheet"));
    expect(sheetDesktop.borderRadius).toBe("18px");
  });

  it("prefers-contrast: more と prefers-reduced-transparency: reduce で不透明フォールバックとぼかし解除へ切り替える", async () => {
    document.documentElement.dataset["theme"] = "light";
    render(
      <GlassSurface data-testid="surface" shape="menu">
        設定
      </GlassSurface>,
    );
    const el = screen.getByTestId("surface");
    const solidColor = tokenColor("surface-glass-solid");

    await setEmulatedMedia([{ name: "prefers-contrast", value: "more" }]);
    const highContrast = getComputedStyle(el);
    expect(highContrast.backgroundColor).toBe(solidColor);
    expect(highContrast.backdropFilter).toBe("none");

    await setEmulatedMedia([
      { name: "prefers-contrast", value: "no-preference" },
      { name: "prefers-reduced-transparency", value: "reduce" },
    ]);
    const reducedTransparency = getComputedStyle(el);
    expect(reducedTransparency.backgroundColor).toBe(solidColor);
    expect(reducedTransparency.backdropFilter).toBe("none");
  });

  it("3 条件のフォールバック規則（@supports not、prefers-reduced-transparency、prefers-contrast）を共有 CSS に持つ", () => {
    render(
      <GlassSurface data-testid="fallback" shape="menu">
        設定
      </GlassSurface>,
    );
    const rootClasses = Array.from(screen.getByTestId("fallback").classList);
    const rules = collectCssRules();

    const supportsFallback = rules.filter(
      (rule): rule is CSSSupportsRule =>
        rule instanceof CSSSupportsRule &&
        /\bnot\b/i.test(rule.conditionText) &&
        /backdrop-filter/i.test(rule.conditionText),
    );
    expect(supportsFallback.length).toBeGreaterThan(0);

    const matchingStyleRules = supportsFallback.flatMap((supportsRule) =>
      Array.from(supportsRule.cssRules).filter(
        (child): child is CSSStyleRule =>
          child instanceof CSSStyleRule &&
          rootClasses.some((cls) => child.selectorText.includes(`.${cls}`)),
      ),
    );
    expect(matchingStyleRules.length).toBeGreaterThan(0);
    expect(
      matchingStyleRules.some(
        (styleRule) =>
          styleRule.style.getPropertyValue("background-color").trim() ===
            "var(--app-color-surface-glass-solid)" &&
          styleRule.style.getPropertyValue("backdrop-filter").trim() === "none",
      ),
    ).toBe(true);

    const mediaRules = rules.filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule);
    expect(
      mediaRules.some((rule) =>
        rule.conditionText.includes("prefers-reduced-transparency: reduce"),
      ),
    ).toBe(true);
    expect(mediaRules.some((rule) => rule.conditionText.includes("prefers-contrast: more"))).toBe(
      true,
    );
  });

  it.each(["light", "dark"] as const)(
    "%s テーマの透過ガラス上の文字は、後ろが真っ黒でも真っ白でも 4.5:1 以上、非文字は 3:1 以上になる",
    (theme) => {
      document.documentElement.dataset["theme"] = theme;
      render(
        <GlassSurface data-testid="glass" shape="menu">
          確認
        </GlassSurface>,
      );
      const glassBg = parseComputedColor(
        getComputedStyle(screen.getByTestId("glass")).backgroundColor,
      );
      expect(glassBg[3]).toBeLessThan(1);

      const overBlack = alphaComposite(glassBg, BLACK_RGB);
      const overWhite = alphaComposite(glassBg, WHITE_RGB);

      for (const token of GLASS_TEXT_TOKENS) {
        const [r, g, b] = parseComputedColor(tokenColor(token));
        const fg: Rgb = [r, g, b];
        expect(contrastRatio(fg, overBlack), `${theme} ${token} over black`).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(contrastRatio(fg, overWhite), `${theme} ${token} over white`).toBeGreaterThanOrEqual(
          4.5,
        );
      }

      for (const token of GLASS_NON_TEXT_TOKENS) {
        const [r, g, b] = parseComputedColor(tokenColor(token));
        const fg: Rgb = [r, g, b];
        expect(contrastRatio(fg, overBlack), `${theme} ${token} over black`).toBeGreaterThanOrEqual(
          3,
        );
        expect(contrastRatio(fg, overWhite), `${theme} ${token} over white`).toBeGreaterThanOrEqual(
          3,
        );
      }
    },
  );
});
