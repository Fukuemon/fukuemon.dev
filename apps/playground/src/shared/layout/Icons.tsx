/** 狭い配置のタブとドロワーのボタンに描く 20px の印。どれも `aria-hidden` にする。 */
const icon = (d: string) => (
  <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 20 20" width="20">
    <path d={d} stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

/** 狭い配置の「エディタ」のタブと、SQL の「入力」のタブに描く。 */
export const EDITOR_ICON = icon("M7.5 6L3.5 10l4 4M12.5 6l4 4-4 4");
/** 狭い配置の「ターミナル」のタブに描く。 */
export const TERMINAL_ICON = icon("M3.5 6l4 4-4 4M9.5 14.5h7");
/** 狭い配置の「ログ」のタブに描く。 */
export const LOG_ICON = icon("M3.5 5.5h1M7 5.5h9.5M3.5 10h1M7 10h9.5M3.5 14.5h1M7 14.5h9.5");
/** 狭い配置の「プレビュー」のタブに描く。 */
export const PREVIEW_ICON = icon("M2.75 3.75h14.5v12.5H2.75zM2.75 7.25h14.5");
/** 狭い配置で、ファイルのドロワーを開くボタンに描く。 */
export const FOLDER_ICON = icon("M2.75 4.75h5l1.5 1.5h8v9h-14.5z");
/** SQL の「結果」のタブに描く。 */
export const RESULT_ICON = icon(
  "M2.75 3.75h14.5v12.5H2.75zM2.75 8.25h14.5M2.75 12.25h14.5M8.25 8.25v8",
);
/** SQL のパネルだけの画面の、テーブルの一覧のタブに描く。 */
export const TABLE_ICON = icon("M2.75 4.75h14.5M2.75 10h14.5M2.75 15.25h14.5");
/** SQL のパネルだけの画面の、「ER 図」のタブに描く。 */
export const ER_ICON = icon("M2.75 3.75h6v5h-6zM11.25 11.25h6v5h-6zM8.75 6.25H10v7.5h1.25");
/** 狭い配置の「SQL」のタブに描く。 */
export const DATABASE_ICON = icon(
  "M3.75 5c0-1.1 2.8-2 6.25-2s6.25.9 6.25 2-2.8 2-6.25 2-6.25-.9-6.25-2zM3.75 5v10c0 1.1 2.8 2 6.25 2s6.25-.9 6.25-2V5M3.75 10c0 1.1 2.8 2 6.25 2s6.25-.9 6.25-2",
);
