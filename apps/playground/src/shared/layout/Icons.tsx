/** 狭い配置のタブとドロワーのボタンに描く 20px の印。どれも `aria-hidden` にする。 */
const icon = (d: string) => (
  <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 20 20" width="20">
    <path d={d} stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

/** エディタの印。 */
export const EDITOR_ICON = icon("M7.5 6L3.5 10l4 4M12.5 6l4 4-4 4");
/** 端末の印。 */
export const TERMINAL_ICON = icon("M3.5 6l4 4-4 4M9.5 14.5h7");
/** プレビューの印。 */
export const PREVIEW_ICON = icon("M2.75 3.75h14.5v12.5H2.75zM2.75 7.25h14.5");
/** ファイルの一覧の印。 */
export const FOLDER_ICON = icon("M2.75 4.75h5l1.5 1.5h8v9h-14.5z");
/** SQL の結果の印。 */
export const RESULT_ICON = icon(
  "M2.75 3.75h14.5v12.5H2.75zM2.75 8.25h14.5M2.75 12.25h14.5M8.25 8.25v8",
);
/** テーブルの一覧の印。 */
export const TABLE_ICON = icon("M2.75 4.75h14.5M2.75 10h14.5M2.75 15.25h14.5");
/** ER 図の印。 */
export const ER_ICON = icon("M2.75 3.75h6v5h-6zM11.25 11.25h6v5h-6zM8.75 6.25H10v7.5h1.25");
/** DB の印。 */
export const DATABASE_ICON = icon(
  "M3.75 5c0-1.1 2.8-2 6.25-2s6.25.9 6.25 2-2.8 2-6.25 2-6.25-.9-6.25-2zM3.75 5v10c0 1.1 2.8 2 6.25 2s6.25-.9 6.25-2V5M3.75 10c0 1.1 2.8 2 6.25 2s6.25-.9 6.25-2",
);
