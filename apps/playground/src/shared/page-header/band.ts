/**
 * ヘッダと知らせの並びのクラス。狭い配置では、ページのヘッダを地の上に置き、面と罫を付けず、1 段に収める。
 * 広い配置では、ペインと同じ面の帯にし、下に罫を引く（apps/playground/DesignDoc.md）。
 * 横に並ぶボタンは、触る端末で押せる領域が重ならないよう、見た目の間を 12px 空ける（apps/playground/adr/dense-text-and-targets.md）。
 */
export const BAND_CLASS = {
  narrow: {
    root: "flex flex-col gap-2",
    header: "flex min-h-11 items-center gap-2 px-3",
    name: "min-w-0 truncate text-label-compact font-semibold text-text",
    actions: "ml-auto flex shrink-0 items-center gap-2",
    notices: "flex flex-col gap-2 px-1 empty:hidden",
  },
  wide: {
    root: "flex flex-col",
    header:
      "flex min-h-pane-band flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-surface-pane px-3 py-1",
    name: "min-w-0 truncate text-body-compact text-text-secondary",
    actions: "ml-auto flex shrink-0 items-center gap-3",
    notices: "flex flex-col gap-2 border-b border-border bg-surface-pane px-3 py-2 empty:hidden",
  },
} as const;
