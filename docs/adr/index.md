# ADR の索引

複数の単位にまたがる判断とリポジトリ全体の判断の ADR を話題ごとに並べる。  
1 つの単位だけの判断は、各単位の `adr/` の索引にある。

- [apps/web](apps/web/index.md)
- [apps/playground](apps/playground/index.md)
- [apps/docs-site](apps/docs-site/index.md)
- [apps/admin](apps/admin/index.md)
- [packages/ui](packages/ui/index.md)
- [packages/content-model](packages/content-model/index.md)
- [packages/node-runtime](packages/node-runtime/index.md)
- [packages/go-runtime](packages/go-runtime/index.md)
- [packages/sql-runtime](packages/sql-runtime/index.md)
- [infra](infra/index.md)

## リポジトリと開発ツール

| ADR                                                   | 決定                                                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [pnpm-workspace-monorepo](pnpm-workspace-monorepo.md) | pnpm workspace の monorepo にし、package の境界を最初から物理的に分ける                            |
| [docs-and-symlinks](docs-and-symlinks.md)             | 文書を `docs/` に置き、コードの隣の文書をシンボリックリンクで指す                                  |
| [e2e-per-app](e2e-per-app.md)                         | E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く                                 |
| [quality-tools](quality-tools.md)                     | 品質のチェックに react-doctor、knip、similarity-ts を採り、Bun と Biome を採らない                 |
| [pin-tools-with-mise](pin-tools-with-mise.md)         | ツールのバージョンを mise で固定する                                                               |
| [vite-plus-scope](vite-plus-scope.md)                 | Vite+ を、apps/web の build のキャッシュ、apps/playground の実行、packages/ui のテストに限って使う |

## サイトとコンテンツ

| ADR                                                       | 決定                                                                                                             |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [no-reader-identity](no-reader-identity.md)               | 読者の identity を前提とする機能を作らず、バックエンドを持たない                                                 |
| [single-content-type](single-content-type.md)             | コンテンツの種別を記事の 1 つにし、構成を記事の形式で表す                                                        |
| [series-as-directory](series-as-directory.md)             | シリーズを、記事の原稿のディレクトリで表す                                                                       |
| [css-modules-and-stylelint](css-modules-and-stylelint.md) | スタイルを CSS Modules で書き、design-system の stylelint と check-raw-values で原則を検査する                   |
| [system-font-for-body](system-font-for-body.md)           | 本文をシステムフォントで描き、Web フォントを記事の題、見出し、プレイグラウンドの教材の名前の明朝と等幅だけにする |
| [theme-passed-by-url](theme-passed-by-url.md)             | ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す                                   |

## 配信基盤

| ADR                                                                     | 決定                                                                                                                                                                       |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [cloudflare-workers-static-assets](cloudflare-workers-static-assets.md) | 配信に Cloudflare Workers Static Assets を使い、Pages を使わない                                                                                                           |
| [terraform-wrangler-boundary](terraform-wrangler-boundary.md)           | 基盤の設定を Terraform が、アプリの deploy と runtime の設定を Wrangler が管理し、1 つのリソースを両方から管理しない                                                       |
| [secrets-and-credentials](secrets-and-credentials.md)                   | runtime の secret を Terraform の state に載せず、credential を deploy と apply の 2 系統に分ける                                                                          |
| [subdomains-and-workers](subdomains-and-workers.md)                     | 訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる |
| [two-environments-dev-and-prod](two-environments-dev-and-prod.md)       | 配信環境を dev と prod の 2 つ、ブランチを develop と main の 2 つにする                                                                                                   |

## プレイグラウンドの origin と実行環境

| ADR                                                                     | 決定                                                                                                                              |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [playground-as-one-app](playground-as-one-app.md)                       | プレイグラウンドを 1 つのアプリとして play.fukuemon.dev の 1 つの Worker に置く                                                   |
| [playground-origin-boundary](playground-origin-boundary.md)             | プレイグラウンドのコードから fukuemon.dev のデータに届かないようにし、他人が用意したコードを訪問者の操作なしに動かさない          |
| [cross-origin-isolation-scope](cross-origin-isolation-scope.md)         | cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す                                  |
| [runtime-packages-and-bridge](runtime-packages-and-bridge.md)           | 実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する                             |
| [playground-projects-as-json](playground-projects-as-json.md)           | 記事の埋め込みの初期ファイルと設定を apps/web のビルドが JSON にし、プレイグラウンドが埋め込みの ID で読む                        |
| [article-bar-controls-embed-frame](article-bar-controls-embed-frame.md) | 記事のバーと埋め込み枠で送信元を確認し、postMessage でペインを切り替える                                                          |
| [shared-pglite](shared-pglite.md)                                       | ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する                   |
| [one-tab-per-database](one-tab-per-database.md)                         | 保存する DB を開くタブを、保存名ごとの Web Locks で 1 つに限る                                                                    |
| [record-http-and-console](record-http-and-console.md)                   | HTTP の流れとコンソールを、実行環境の中の preload とプレビューのスクリプトで記録し、記録の行を端末に出さない                      |
| [go-sandbox-origin](go-sandbox-origin.md)                               | 訪問者の Go のプログラムを、別の origin の sandbox の iframe の中の Web Worker で動かし、外への HTTP を送らない                   |
| [shell-pane-with-unkernel](shell-pane-with-unkernel.md)                 | シェルのペインを、入れ済みの Alpine のイメージで unkernel で動かし、外への HTTP を許したホストだけを取りに行く Worker で通す      |
| [embed-runtimes-for-database-node](embed-runtimes-for-database-node.md) | 記事の iframe の runtimes に埋め込みの設定の tool を写し、DB を使う Node のプロジェクトには sql を足す                            |
| [ide-and-shell-bridge](ide-and-shell-bridge.md)                         | IDE のファイルとシェルの同期は Node の実行環境の作業ディレクトリを正とし、Node の実行環境とシェルの間は HTTP の要求だけを中継する |
| [no-input-zoom-on-ios](no-input-zoom-on-ios.md)                         | iOS と iPadOS の WebKit のときだけ、viewport に maximum-scale=1 を足して入力時の拡大を止める                                      |

## キャンバスとスライド

| ADR                                                                     | 決定                                                                                                                                        |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [canvas-tools](canvas-tools.md)                                         | キャンバスを、構成図の draw.io の Embed Mode と、手描きの図の Excalidraw の、別のパスの 2 つのツールにする                                  |
| [canvas-figures-in-articles](canvas-figures-in-articles.md)             | 記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す |
| [figures-package](figures-package.md)                                   | 図の名前の規則と、ファイルと URL のパスの形を packages/figures に置く                                                                       |
| [slides-editor-with-marp](slides-editor-with-marp.md)                   | スライドのエディタを Marp で作り、テーマの CSS からトークンの CSS 変数を参照する                                                            |
| [published-slides-as-static-pages](published-slides-as-static-pages.md) | 公開するスライドを、ビルドのときに静的な HTML にして /slides/<slug> に置き、記事には iframe で埋め込む                                      |
| [slides-pager](slides-pager.md)                                         | 公開するスライドのページ送りを下の帯に置き、JavaScript が有効なときに全画面の表示とスワイプでの操作を足す                                   |
| [slides-package](slides-package.md)                                     | スライドのテーマ、テンプレート、Marp の設定、ページを組み立てる関数を packages/slides に置く                                                |
| [named-documents-per-tool](named-documents-per-tool.md)                 | キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する                                         |
| [document-records-in-two-stores](document-records-in-two-stores.md)     | 図とスライドを、一覧に出す値と中身の 2 つの object store に分け、訪問者のファイルと別のデータベースに保存する                               |
| [third-party-assets-in-figures](third-party-assets-in-figures.md)       | `content/figures/` の図に入る第三者のアイコンと書体を、MIT License の対象から外す                                                           |

## AI エージェントからの操作

| ADR                                                                         | 決定                                                                                                                                 |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [ai-operations-with-webmcp](ai-operations-with-webmcp.md)                   | AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする                                |
| [ai-operations-permission](ai-operations-permission.md)                     | AI のエージェントからの操作を、ツールごとに 7 日のあいだ保存するスイッチで許可し、消す操作と全体を置き換える操作はページが確認を出す |
| [ai-operations-for-sql-and-go](ai-operations-for-sql-and-go.md)             | AI のエージェントの SQL の操作は入力欄の SQL と結果の表を変えず、Go の操作は今のファイルを実行する                                   |
| [ai-operations-without-confirmation](ai-operations-without-confirmation.md) | AI のエージェントの、コマンド、SQL、Go を実行する操作とファイルを書く操作は、確認なしで実行する                                      |

## 執筆アプリ

| ADR                                                                 | 決定                                                                                                                             |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [admin-app-auth-and-permissions](admin-app-auth-and-permissions.md) | 執筆アプリを admin.fukuemon.dev に置き、Cloudflare Access と Worker の認証のもと GitHub App で専用ブランチの記事と画像だけを書く |
| [drafts-in-private-repo](drafts-in-private-repo.md)                 | 記事の下書きを非公開のリポジトリ fukuemon.dev-drafts に contentId ごとのディレクトリで置き、公開後に削除する                     |
