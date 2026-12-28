/** 歯車のボタンの、画面の左上から測った上端と右端の位置（px） */
export type OpenerEdges = { readonly top: number; readonly right: number };

/** 画面の表示の領域の大きさ（px）。 */
export type ViewportSize = { readonly width: number; readonly height: number };

/** 設定の面の `position: fixed` の位置と、大きさの上限（px） */
export type PanelPlacement = {
  readonly bottom: number;
  readonly right: number;
  readonly maxInlineSize: number;
  readonly maxBlockSize: number;
};

const OPENER_GAP = 8;
const VIEWPORT_MARGIN = 16;
const PANEL_WIDTH_REM = 20;
const SIDE_COUNT = 2;

/**
 * 設定の面を、歯車の上に、右端を歯車にそろえて出すときの位置と大きさの上限を返す。
 * 面の幅は 20rem で、狭い画面では左右に余白を残して縮める。左端が画面の外に出ないよう、右端の位置を抑える
 * @param rem `html` の文字の大きさ（px）
 */
export function panelPlacement(
  opener: OpenerEdges,
  viewport: ViewportSize,
  rem: number,
): PanelPlacement {
  const width = Math.min(PANEL_WIDTH_REM * rem, viewport.width - SIDE_COUNT * VIEWPORT_MARGIN);
  return {
    bottom: viewport.height - opener.top + OPENER_GAP,
    right: Math.min(
      Math.max(VIEWPORT_MARGIN, viewport.width - opener.right),
      viewport.width - VIEWPORT_MARGIN - width,
    ),
    maxInlineSize: viewport.width - SIDE_COUNT * VIEWPORT_MARGIN,
    maxBlockSize: opener.top - OPENER_GAP - VIEWPORT_MARGIN,
  };
}
