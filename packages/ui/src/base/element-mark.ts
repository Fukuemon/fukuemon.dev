/** 画面仕様書の構成要素の目印。要素にそのまま渡す。 */
export type ElementMark = {
  /** 構成要素の名前。 */
  "data-element": string;
  /** 構成要素の種別。省いた要素は「表示」になる。 */
  "data-kind"?: "入力" | "操作";
  /** 繰り返す要素の、要素 ID の形。例: `article-list-row-{contentId}` */
  "data-repeat"?: string;
};
