# 公開するスライドを、ビルドのときに静的な HTML にして /slides/<slug> に置き、記事には iframe で埋め込む

## 決定

- 運営者は公開するスライドの Markdown を `apps/web/src/content/slides/<slug>.md` に置く。
- ビルド時に Node で marp-core を実行し、スライドを `/slides/<slug>` の静的な HTML として生成する。
- ページ送りはリンクと CSS の `:target` で実装し、記事には iframe で埋め込む。
- 公開するスライドと記事に埋め込んだスライドの明暗は、サイトで選択した値に合わせる。
  - 同じ origin のため `localStorage` の `fd-theme` を読み込み、最初の描画の前に適用する。
  - 記事で明暗を切り替えたときは、表示中の埋め込みスライドにもすぐ反映する。

## 理由（Why）

- リンクと `:target` でページ送りすると、JavaScript を無効にしても前後に移動できる。
- iframe で埋め込むと、記事の CSS と Marp の CSS が分離される。
- 記事の schema と分けると、スライドを追加するときに変更するファイルが Markdown の 1 ファイルになる。

## 捨てた案とトレードオフ

- **不採用案**: marp-cli の `bespoke` テンプレートで作る案は、依存が増え、画面の見た目をサイトに合わせにくいため採用しない。
- **不採用案**: 記事の形式にスライドを追加する案は、埋め込むコンテンツを形式にしない決定と合わないため採用しない。
- **不採用案**: `play.fukuemon.dev` のエディタを iframe で表示する案は、閲覧だけの訪問者もエディタの JavaScript を読み込むことになり、JavaScript なしで読めないため採用しない。
- **受け入れた制約**: ページ送りの画面を自前で作って保守し、ページ送りの表示は CSS の `:has()` に依存する。
- **受け入れた制約**: 公開するスライドのページごとにトークンの CSS が含まれる。

## 見直す条件

- スライドに発表者ノートやリアルタイムの操作など、静的な HTML と CSS の `:target` では成り立たない要件が増えたとき。

## 関連

- [スライドの Design Doc](../design/features/slides/DesignDoc.md)
- [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md)
- [theme-passed-by-url](theme-passed-by-url.md)
- [single-content-type](single-content-type.md)
- [slides-editor-with-marp](slides-editor-with-marp.md)
- [slides-pager](slides-pager.md)
