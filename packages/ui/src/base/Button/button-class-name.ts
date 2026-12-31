import { clsx } from "clsx";
import styles from "./Button.module.css";

/** ボタンの見た目の種類。primary は画面の主の操作で、1 つの画面に 1 つまでにする。danger はデータを失う操作を確定するボタンである。 */
export type ButtonVariant = "primary" | "secondary" | "danger";
/**
 * ボタンの高さ。S は 40px で、見た目の外まで 44px を押せる。M は 48px である。
 * XS は 28px で、文字を 13px にする。触る端末（pointer: coarse）では見た目を 32px にし、見た目の外まで 44px を押せる（apps/playground/adr/dense-text-and-targets.md）。コードを動かす画面の帯だけに使う（apps/playground/adr/dense-text-and-targets.md）。
 * ほかの Base の density="compact" と違い、Button は高さを size で選ぶので、同じ軸に XS を足している。
 */
export type ButtonSize = "XS" | "S" | "M";

/**
 * ボタンの丸い形。pill はどの幅でも丸い角にし、色は変えない。narrow-pill は、幅 48rem 未満で祖先に `data-narrow-layout` があるときだけ、丸い角、薄い枠、本文の色の文字にする。
 * narrow-pill は secondary と組み合わせる。文字を本文の色にするので、primary や danger の塗りの面では読みにくくなる。
 */
export type ButtonShape = "pill" | "narrow-pill";

/** ボタンの見た目の指定。 */
export type ButtonStyleOptions = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
};

const VARIANT_CLASS: Record<ButtonVariant, string | undefined> = {
  primary: styles["primary"],
  secondary: styles["secondary"],
  danger: styles["danger"],
};

const SHAPE_CLASS: Record<ButtonShape, string | undefined> = {
  pill: styles["pill"],
  "narrow-pill": styles["narrowPill"],
};

const SIZE_CLASS: Record<ButtonSize, string | undefined> = {
  XS: styles["xs"],
  S: styles["s"],
  M: styles["m"],
};

/**
 * Button と同じ見た目のクラス。React を配らない Astro のページに素の `<button>` を置くときに使う。
 * 輪は要素に `data-focus-ring="outer"` を付けて受ける。
 * Node で動くコード（astro.config.ts から読む rehype のプラグインなど）は、CSS Modules を読めないので、この関数を import しない。
 *
 * @param options - ボタンの種類、高さ、丸い形。省くと primary の M で、丸い形にしない
 * @returns CSS Modules のクラス名を空白でつないだ文字列
 * @example
 * ```tsx
 * <button type="button" className={buttonClassName({ variant: "secondary" })} data-focus-ring="outer">開く</button>
 * ```
 */
export const buttonClassName = ({
  variant = "primary",
  size = "M",
  shape,
}: ButtonStyleOptions = {}) =>
  clsx(
    styles["root"],
    size !== "XS" && styles["stitched"],
    VARIANT_CLASS[variant],
    SIZE_CLASS[size],
    shape && SHAPE_CLASS[shape],
  );
