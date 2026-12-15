# スライドのテーマ、テンプレート、Marp の設定、ページを組み立てる関数を packages/slides に置く

## 決定

- スライドのエディタと `apps/web` のビルドが共有するテーマ、テンプレート、Marp の設定、ページを組み立てる関数を、`@fukuemon/slides` に置く。
- Vite の plugin のコードは、エディタと別のサブパス（`@fukuemon/slides/vite`）から export する。

## 理由（Why）

- 2 つのアプリが同じテーマとページの組み立てを使うと、エディタのプレビュー、書き出した単独の HTML、公開するスライドの見た目が食い違わない。
- 数式と絵文字の画像を無効にする設定が 1 か所にあると、外部の CDN へのリクエストを出さない設定を片方のアプリで書き忘れない。
- サブパスを分けると、エディタの JavaScript に plugin のコードが入らない。

## 捨てた案とトレードオフ

- **不採用案:** テーマの CSS だけを `packages/ui` に置き、Marp の設定を 2 つのアプリに書く案は、設定が 2 か所になるので採らない。
- **不採用案:** `apps/web` のビルドが `apps/playground` のファイルを相対パスで読む案は、package の宣言に出ない依存がアプリの間にできるので採らない。
- **受け入れた制約:** package が 1 つ増え、marp-core のバージョンを上げるとエディタと `apps/web` のビルドが同時に変わる。
- **受け入れた制約:** ページ送りの HTML と CSS は `@fukuemon/ui` のコンポーネントを使わずに package の中に書き、見た目は手で合わせる。

## 見直す条件

- スライドを作るアプリか、公開するスライドをビルドするアプリの片方が、テーマとページの組み立てを使わなくなったときは、package に置く判断を決め直す。

## 関連

- [スライドの Design Doc](../design/features/slides/DesignDoc.md)
- [コードベースの境界と依存規約](../../context/codebase/boundaries.md)
- [slides-editor-with-marp](slides-editor-with-marp.md)
- [published-slides-as-static-pages](published-slides-as-static-pages.md)
