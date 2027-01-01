import type { UnbuiltElement } from "@fukuemon/e2e/screens/elements";

/** ビルドした HTML に出ない構成要素。表の並びは `after` で決め、上から順に差し込む。 */
export const UNBUILT_ELEMENTS: readonly UnbuiltElement[] = [
  {
    screenId: "article-list",
    name: "空表示の案内",
    kind: "表示",
    testid: "article-list-empty",
    after: "画面見出し",
    reason: "not-captured",
    note: "記事が 1 件でもあると出ない",
  },
  {
    screenId: "article-detail",
    name: "「大きく見る」ボタン",
    kind: "操作",
    testid: "article-detail-zoom-open-{index}",
    parent: "記事本文",
    after: "実行環境を開く操作",
    reason: "not-captured",
    note: "スクリプトがひな形から本文に足すので、ビルドした HTML の本文に出ない",
  },
  {
    screenId: "top-garden",
    name: "「ほかの N 件」",
    kind: "操作",
    testid: "top-garden-more-achievements-{list}",
    parent: "経歴セクション",
    after: "執筆の項目",
    reason: "not-captured",
    note: "一覧が 4 件以下の間は出ない",
  },
];

/**
 * 画面の、ビルドした HTML に出ない構成要素の名前を返す。撮影のコードが、写らない要素として渡す。
 *
 * @param screenId - 画面 ID
 * @returns 名前の並び。無ければ空
 * @example
 * unbuiltNames("article-list"); // => ["空表示の案内"]
 */
export function unbuiltNames(screenId: string): string[] {
  return UNBUILT_ELEMENTS.filter((element) => element.screenId === screenId).map(
    (element) => element.name,
  );
}
