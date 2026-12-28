# 公開するスライドを、ビルドのときに静的な HTML にして /slides/<slug> に置き、記事には iframe で埋め込む

## 決定

- 運営者は公開するスライドの Markdown を `apps/web/src/content/slides/<slug>.md` に置く。
- ビルドは Node で marp-core を動かし、スライドを `/slides/<slug>` の静的な HTML にする。
- ページ送りはリンクと CSS の `:target` で作り、記事には iframe で埋め込む。
- 公開するスライドと記事に埋め込んだスライドの明暗は、サイトで選んだ値に合わせる。同じ origin なので `localStorage` の `fd-theme` を読み、最初の描画の前に当てる。記事で明暗を切り替えたときは、表示中の埋め込みのスライドもすぐ変える。

## 理由（Why）

- リンクと `:target` で送ると、JavaScript を無効にしても前後に送れる。
- iframe で埋め込むと、記事の CSS と Marp の CSS が分かれる。
- 記事の schema と分けると、スライドを足すときに変えるファイルが Markdown の 1 枚になる。

## 捨てた案とトレードオフ

- **不採用案:** marp-cli の `bespoke` のテンプレートで作る案は、依存が増え、画面の見た目をサイトに合わせにくいので採らない。
- **不採用案:** 記事の形式にスライドを足す案は、埋め込むコンテンツを形式にしない決定と合わないので採らない。
- **不採用案:** `play.fukuemon.dev` のエディタを iframe で見せる案は、見るだけの訪問者もエディタの JavaScript を読み込み、JavaScript なしで読めないので採らない。
- **受け入れた制約:** ページ送りの画面を自分で作って保守し、送りの表示は CSS の `:has()` に依る。
- **受け入れた制約:** 公開するスライドのページごとに、トークンの CSS が入る。

## 見直す条件

- スライドに発表者ノートやリアルタイムの操作など、静的な HTML と CSS の `:target` では成り立たない要件が増えたとき。

## 関連

- [スライドの Design Doc](../design/features/slides/DesignDoc.md)
- [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md)
- [theme-passed-by-url](theme-passed-by-url.md)
- [single-content-type](single-content-type.md)
- [slides-editor-with-marp](slides-editor-with-marp.md)
- [slides-pager](slides-pager.md)
