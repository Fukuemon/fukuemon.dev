import type { UnbuiltElement } from "@fukuemon/e2e/screens/elements";

const UNIMPLEMENTED = {
  screenId: "article-detail",
  kind: "操作",
  reason: "unimplemented",
  note: "未実装（#624）",
} as const;

/** ビルドした HTML に出ない構成要素。表の並びは `after` で決め、上から順に差し込む。 */
export const UNBUILT_ELEMENTS: readonly UnbuiltElement[] = [
  {
    ...UNIMPLEMENTED,
    name: "バーのペインボタン",
    testid: "article-detail-bar-pane-{pane}",
    after: "記事本文",
  },
  {
    ...UNIMPLEMENTED,
    name: "バーの「保存」ボタン",
    testid: "article-detail-bar-save",
    after: "バーのペインボタン",
  },
  {
    ...UNIMPLEMENTED,
    name: "バーの「実行」ボタン",
    testid: "article-detail-bar-run",
    after: "バーの「保存」ボタン",
  },
  {
    ...UNIMPLEMENTED,
    name: "面の高さを変えるボタン",
    testid: "article-detail-sheet-height",
    after: "バーの「実行」ボタン",
  },
  {
    ...UNIMPLEMENTED,
    name: "節のコードを切り替えるボタン",
    testid: "article-detail-section-switch",
    after: "面の高さを変えるボタン",
  },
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
    screenId: "top-garden",
    name: "作品の項目",
    kind: "操作",
    testid: "top-garden-work-{index}",
    parent: "ポートフォリオセクション",
    after: "ポートフォリオセクション",
    reason: "not-captured",
    note: "作品が 0 件の間は出ない",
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
