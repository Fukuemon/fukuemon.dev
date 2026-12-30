# apps/web の ADR の索引

## 描画と記事

| ADR                                                                       | 決定                                                                                                          |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [astro-without-starlight](astro-without-starlight.md)                     | Starlight を使わず、Astro だけで画面を組み、コードの見た目に Expressive Code を使う                           |
| [content-loader-and-lib-content](content-loader-and-lib-content.md)       | データソースの切り替え点を content.config.ts の loader の 1 か所にし、ページから astro:content を直接読まない |
| [mermaid-with-pele](mermaid-with-pele.md)                                 | mermaid の図を、ビルドでも島でも Pele で SVG にする                                                           |
| [article-urls](article-urls.md)                                           | 記事の URL を /articles/ の下に置き、古いサイトの URL を転送しない                                            |
| [section-code-from-preceding-embed](section-code-from-preceding-embed.md) | 直前の埋め込みを節のコードとし、実行環境の起動後は自動で切り替えない                                          |
| [site-header-with-sign-logo](site-header-with-sign-logo.md)               | 全ページに署名ロゴとカプセル形ナビのヘッダーを置き、40px 超スクロールで透過ガラスの帯を出す                   |
| [mobile-bottom-bar](mobile-bottom-bar.md)                                 | 幅 48rem 未満の一覧、シリーズ、404 に、記事とプレイグラウンドへ移る下のバーを固定表示する                     |

## トップの庭と背景

| ADR                                                           | 決定                                                                                                       |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [sumi-gate-and-garden](sumi-gate-and-garden.md)               | トップの最初の訪問で水墨の門を描き、門をくぐった後は、縦のスクロールで進む立体の庭の前にプロフィールを出す |
| [garden-by-season-and-time](garden-by-season-and-time.md)     | トップの庭の絵を、訪問者の端末の日付と時刻で、季節と時間帯ごとに変える                                     |
| [ink-gate-svg-on-first-visit](ink-gate-svg-on-first-visit.md) | 墨の絵と署名の SVG を、トップの HTML に入れず、最初の訪問のときだけ読み込む                                |
| [ink-background-as-css-mask](ink-background-as-css-mask.md)   | 庭を出さないトップと一覧の画面全体に、霞が流れる薄墨の絵を CSS の mask で敷く                              |
| [top-lighthouse-measurement](top-lighthouse-measurement.md)   | トップの Lighthouse の合否を、Metal の GPU と simulate のスロットリングで 5 回測った中央値で判定する       |
