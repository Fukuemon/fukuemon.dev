# 記事の URL を /articles/ の下に置き、古いサイトの URL を転送しない

## 決定

- 記事の URL は `/articles/<slug>` と `/articles/<series>/<slug>` にし、記事のパスに使えない予約語を持たない。
- 記事の一覧は `/articles` の 1 つにし、手順の形式の記事を足すときは「ハンズオン」のラベルを付ける方針にする。
- 古いサイトの URL（`/blog`、`/labs/<path>` など）は転送せず、404 のページから記事の一覧とトップへ案内する。

## 理由（Why）

- 記事を `/articles/` の下にまとめると、ほかのトップレベルの URL（`/series` や `/playground` など）とパスが衝突しない。
- 古いサイトと同じ中身のページが存在しないため、リダイレクトを保つ理由がなく、`apps/web/public/_redirects` を置かずに済む。
- 一覧を種別ごとに分けず 1 つに保つと、記事を増やしても一覧と URL が増えない。

## 捨てた案とトレードオフ

- **不採用案:** 古いサイトの `/blog` や `/labs/<path>` を新しい URL へ転送する案は、対応する同じ中身のページが存在せず転送規則を保守し続けるので採らない。
- **不採用案:** 記事とハンズオンで `/articles/` と別の一覧 URL を作る案は、種別を 1 つにする方針に反し、シリーズが種別をまたぐとディレクトリでシリーズを表せないので採らない。
- **受け入れた制約:** 古いサイトの URL を直接開いた訪問者には 404 ページが表示され、一覧のページから目的の記事を探し直す必要がある。

## 見直す条件

- 記事以外の独立した URL 体系を持つコンテンツ種別を追加することになったとき。

## 関連

- [サイト（apps/web）](../DesignDoc.md)
- [配置規則と URL 規約](../../../context/codebase/placement.md)
- [コンテンツ](../../../context/domain/content.md)
- [single-content-type](../../../docs/adr/single-content-type.md)
- [series-as-directory](../../../docs/adr/series-as-directory.md)
