import { clsx } from "clsx";
import styles from "./GlassSurface.module.css";

/**
 * ガラスの面の形。
 * - `bar`: 画面幅に敷く帯（角丸なし）
 * - `pill`: カプセル形のバーとボタン（高さの半分）
 * - `menu`: 浮くメニュー（20px）
 * - `sheet`: 引き上がる面の外側（狭い画面では上端 26px、幅 48rem 以上では 18px）
 */
export type GlassSurfaceShape = "bar" | "pill" | "menu" | "sheet";

/** ガラスの面の見た目の指定。 */
export type GlassSurfaceStyleOptions = Readonly<{
  shape?: GlassSurfaceShape;
}>;

const SHAPE_CLASS: Record<GlassSurfaceShape, string | undefined> = {
  bar: styles["bar"],
  pill: styles["pill"],
  menu: styles["menu"],
  sheet: styles["sheet"],
};

/**
 * GlassSurface と同じ見た目のクラス名を返す。
 * React を配らない Astro のページで、透過ガラスの面と 3 条件のフォールバックを共有するときに使う。
 *
 * @param options - 面の形の指定。省略時は `menu` にする
 * @returns CSS Modules のクラス名
 * @example
 * ```ts
 * const className = glassSurfaceClassName({ shape: "bar" });
 * ```
 */
export const glassSurfaceClassName = ({ shape = "menu" }: GlassSurfaceStyleOptions = {}): string =>
  clsx(styles["root"], SHAPE_CLASS[shape]);
