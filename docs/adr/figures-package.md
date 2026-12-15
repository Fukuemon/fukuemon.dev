# 図の名前の規則と、ファイルと URL のパスの形を packages/figures に置く

## 決定

- 図の名前の規則と、ファイルの名前と URL のパスの形を、`@fukuemon/figures` に置く。
- `@fukuemon/figures` は、workspace のほかの package と React に依存せず、SVG を読む処理、`fetch`、2 つのアプリの origin の値を持たない。

## 理由（Why）

- 図を出力する `apps/web` と、読む `apps/playground` が、同じ規則とパスの形を使うため。
- `apps/playground` は `apps/web` に依存しないので、2 つのアプリが共有する規則は package に置く。

## 捨てた案とトレードオフ

- **不採用案:** `apps/web` と `apps/playground` の 2 か所に同じ形を書く案は、片方だけを直すとビルドが通ったまま「キャンバスで開く」のリンクの先で図を読めなくなるので採らない。
- **受け入れた制約:** workspace の package が 1 つ増える。
- **受け入れた制約:** 図を描いたツールの型と、保存する図のツールの種類が、同じ文字列を別々に持つ。

## 見直す条件

- 図を出力する側か読む側の片方が、図の名前とパスの形を使わなくなったときは、package に置く判断を決め直す。

## 関連

- [キャンバスの Design Doc](../design/features/canvas/DesignDoc.md)
- [コードベースの境界と依存規約](../../context/codebase/boundaries.md)
- [canvas-figures-in-articles](canvas-figures-in-articles.md)
- [playground-projects-as-json](playground-projects-as-json.md)
