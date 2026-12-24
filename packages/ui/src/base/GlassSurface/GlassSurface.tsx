import type { HTMLAttributes } from "react";
import { glassSurfaceClassName, type GlassSurfaceStyleOptions } from "./glass-surface-class-name";

export type { GlassSurfaceShape } from "./glass-surface-class-name";

/** GlassSurface が描く HTML 要素のタグ名。 */
export type GlassSurfaceElement = "div" | "section" | "aside" | "nav" | "header";

/** GlassSurface の props。見た目の上書きを防ぐため className と style は受け取らない。 */
export type GlassSurfaceProps = Omit<HTMLAttributes<HTMLElement>, "className" | "style"> &
  GlassSurfaceStyleOptions & {
    /** 描く HTML 要素のタグ名。既定は `div`。 */
    as?: GlassSurfaceElement;
  };

/**
 * 操作の面にだけ使う透過ガラスの面。
 * `backdrop-filter` 非対応、`prefers-reduced-transparency: reduce`、`prefers-contrast: more` の 3 条件では不透明の面へ切り替わる。
 *
 * @param props - 面の形、描く HTML 要素、子要素と標準の HTML 属性
 * @returns 透過ガラスの面を描画する React 要素
 * @example
 * ```tsx
 * <GlassSurface shape="pill">操作の帯</GlassSurface>
 * ```
 */
export function GlassSurface({
  as = "div",
  shape = "menu",
  children,
  ...props
}: GlassSurfaceProps) {
  const Tag = as;
  return (
    <Tag {...props} className={glassSurfaceClassName({ shape })}>
      {children}
    </Tag>
  );
}
