# apps/web の ADR の索引

## 描画と記事

| ADR                                                | 題                                                                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [ADR-0001](0001-astro-without-starlight.md)        | Starlight を使わず、Astro だけで画面を組み、コードの見た目に Expressive Code を使う                           |
| [ADR-0002](0002-content-loader-and-lib-content.md) | データソースの切り替え点を content.config.ts の loader の 1 か所にし、ページから astro:content を直接読まない |
| [ADR-0003](0003-mermaid-with-pele.md)              | mermaid の図を、ビルドでも島でも Pele で SVG にする                                                           |
| [ADR-0004](0004-article-urls.md)                   | 記事の URL を /articles/ の下に置き、古いサイトの URL を転送しない                                            |
| [ADR-0005](0005-site-header-with-sign-logo.md)     | 全てのページに、イントロの署名をロゴにしたヘッダーを置き、ナビに記事とプレイグラウンドを並べる                |

## トップの庭と背景

| ADR                                             | 題                                                                                                   |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [ADR-0006](0006-sumi-gate-and-garden.md)        | トップの最初の訪問で水墨の門を描き、門をくぐった立体の庭にプロフィールを置く                         |
| [ADR-0007](0007-garden-by-season-and-time.md)   | トップの庭の絵を、訪問者の端末の日付と時刻で、季節と時間帯ごとに変える                               |
| [ADR-0008](0008-ink-gate-svg-on-first-visit.md) | 墨の絵と署名の SVG を、トップの HTML に入れず、最初の訪問のときだけ読み込む                          |
| [ADR-0009](0009-ink-background-as-css-mask.md)  | 庭を出さないトップと一覧の画面全体に、霞が流れる薄墨の絵を CSS の mask で敷く                        |
| [ADR-0010](0010-top-lighthouse-measurement.md)  | トップの Lighthouse の合否を、Metal の GPU と simulate のスロットリングで 5 回測った中央値で判定する |
