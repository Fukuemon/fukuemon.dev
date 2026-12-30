import type { TimeOfDay } from "../../domain/season";
import { SCROLL_TEXT_COLORS } from "./ink/scene-colors.logic";

/** 時間帯の本文の文字と余白の色を CSS の変数に入れ、同じ色の組を返す。 */
export function applyScrollColors(
  style: Pick<CSSStyleDeclaration, "setProperty">,
  time: TimeOfDay,
) {
  const colors = SCROLL_TEXT_COLORS[time];
  style.setProperty("--scroll-text", colors.text);
  style.setProperty("--scroll-sub", colors.sub);
  style.setProperty("--scroll-margin-color", colors.margin);
  return colors;
}
