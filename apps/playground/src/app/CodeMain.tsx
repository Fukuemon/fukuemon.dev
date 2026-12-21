import type { ReactNode } from "react";

import { useLayoutMode } from "../shared/layout/useLayoutMode";

/**
 * ページの地。ペインを並べる画面は、画面の高さに収め、ペインを間を空けずに並べる（apps/playground/adr/flush-panes.md）。
 * PC の配置では、ヘッダの帯とペインで画面を埋める。狭い配置のツールのページでは、ヘッダを地の上に置く。
 * SQL のパネルだけの画面と案内の画面は、PC の配置では地の上に記事と同じ幅の列を置き、ページを縦に送る。狭い配置では、題と知らせを縁から離すために、地に余白を取る。
 * 記事に埋め込んだ狭い配置では、地を出さず、ペインの面を枠いっぱいに置く。
 */
export function CodeMain({
  embedded,
  column,
  children,
}: {
  embedded: boolean;
  column: boolean;
  children: ReactNode;
}) {
  const mode = useLayoutMode();
  const className =
    column && mode === "wide"
      ? "min-h-dvh min-w-0 bg-surface-ground p-1.5"
      : column && !embedded
        ? "flex h-dvh min-w-0 flex-col gap-1.5 bg-surface-ground p-1.5"
        : mode === "wide" || embedded
          ? "flex h-dvh min-w-0 flex-col bg-surface-pane"
          : "flex h-dvh min-w-0 flex-col bg-surface-ground";
  return <main className={className}>{children}</main>;
}
