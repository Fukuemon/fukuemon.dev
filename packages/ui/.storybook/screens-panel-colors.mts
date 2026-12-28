/**
 * 仕様パネルに渡す色。パネルは Story の外側に描かれて CSS 変数が届かないので、トークンの原典の JSON から値を読む。
 */
import dark from "../src/tokens/app-dark.tokens.json" with { type: "json" };
import light from "../src/tokens/app.tokens.json" with { type: "json" };
import base from "../src/tokens/base.tokens.json" with { type: "json" };

import type { ScreensPanelColorOverrides, ScreensPanelColors } from "./screens-panel/manager.tsx";

type ColorName =
  | "surface"
  | "surface-subtle"
  | "text"
  | "text-secondary"
  | "border"
  | "border-field"
  | "primary"
  | "primary-surface"
  | "text-inverse"
  | "focus"
  | "danger"
  | "danger-surface";
type ColorTokens = Record<ColorName, { $value: string }>;

function resolve(reference: string): string {
  const name = reference.replace(/^\{base\.color\.|\}$/g, "");
  const token: unknown = Reflect.get(base.base.color, name);
  if (typeof token === "object" && token !== null && "$value" in token) {
    if (typeof token.$value === "string") return token.$value;
  }
  throw new Error(`base の色トークンを解決できない: ${reference}`);
}

function panelColors(color: ColorTokens): ScreensPanelColors {
  return {
    surface: resolve(color.surface.$value),
    subtle: resolve(color["surface-subtle"].$value),
    ground: resolve(color["surface-subtle"].$value),
    text: resolve(color.text.$value),
    muted: resolve(color["text-secondary"].$value),
    border: resolve(color.border.$value),
    field: resolve(color["border-field"].$value),
    primary: resolve(color.primary.$value),
    primarySurface: resolve(color["primary-surface"].$value),
    onPrimary: resolve(color["text-inverse"].$value),
    focus: resolve(color.focus.$value),
    warn: resolve(color.danger.$value),
    warnSurface: resolve(color["danger-surface"].$value),
    // constraint: 番号と枠は撮影した画像に重ねるので、パネルの明暗によらずライトの値にする
    mark: resolve(light.app.color.danger.$value),
    onMark: resolve(light.app.color["text-inverse"].$value),
  };
}

/** 仕様パネルに当てる、ライトとダークの色。アプリの画面の色トークンから作る。 */
export const SCREENS_PANEL_COLORS: ScreensPanelColorOverrides = {
  light: panelColors(light.app.color),
  dark: panelColors(dark["app-dark"].color),
};
