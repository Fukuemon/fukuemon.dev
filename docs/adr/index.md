# ADR の索引

単位をまたぐ判断と、リポジトリ全体の判断の ADR を、話題ごとに並べる。  
単位だけの判断は、単位の `adr/` の索引にある。

- [apps/web](../../apps/web/adr/index.md)
- [apps/playground](../../apps/playground/adr/index.md)
- [apps/docs-site](../../apps/docs-site/adr/index.md)
- [packages/ui](../../packages/ui/adr/index.md)
- [packages/content-model](../../packages/content-model/adr/index.md)
- [packages/node-runtime](../../packages/node-runtime/adr/index.md)
- [packages/go-runtime](../../packages/go-runtime/adr/index.md)
- [packages/sql-runtime](../../packages/sql-runtime/adr/index.md)
- [infra](../../infra/adr/index.md)

## リポジトリと開発のツール

| ADR                                         | 題                                                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [ADR-0001](0001-pnpm-workspace-monorepo.md) | pnpm workspace の monorepo にし、package の境界を最初から物理的に分ける                            |
| [ADR-0002](0002-docs-and-symlinks.md)       | 文書を `docs/` に置き、Design Doc をシンボリックリンクで指す                                       |
| [ADR-0003](0003-e2e-per-app.md)             | E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く                                 |
| [ADR-0004](0004-quality-tools.md)           | 品質のチェックに react-doctor、knip、similarity-ts を採り、Bun と Biome を採らない                 |
| [ADR-0005](0005-pin-tools-with-mise.md)     | ツールのバージョンを mise で固定する                                                               |
| [ADR-0006](0006-vite-plus-scope.md)         | Vite+ を、apps/web の build のキャッシュ、apps/playground の実行、packages/ui のテストに限って使う |

## サイトとコンテンツ

| ADR                                            | 題                                                                                                                    |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| [ADR-0007](0007-no-reader-identity.md)         | 読者の identity を前提とする機能を作らず、バックエンドを持たない                                                      |
| [ADR-0008](0008-single-content-type.md)        | コンテンツの種別を記事の 1 つにし、構成を記事の形式で表す                                                             |
| [ADR-0009](0009-series-as-directory.md)        | シリーズを、記事の原稿のディレクトリで表す                                                                            |
| [ADR-0024](0024-tailwind-and-theme-from-ui.md) | Tailwind CSS v4 でスタイルを書き、サイトの共通の CSS で preflight を読み、トークンを packages/ui のテーマ変数から使う |
| [ADR-0025](0025-system-font-for-body.md)       | 本文をシステムフォントで描き、Web フォントを記事の題と見出しの明朝と等幅だけにする                                    |

## 配信の基盤

| ADR                                                  | 題                                                                                                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ADR-0010](0010-cloudflare-workers-static-assets.md) | 配信に Cloudflare Workers Static Assets を使い、Pages を使わない                                                                                                           |
| [ADR-0011](0011-terraform-wrangler-boundary.md)      | 基盤の設定を Terraform が、アプリの deploy と runtime の設定を Wrangler が管理し、1 つのリソースを両方から管理しない                                                       |
| [ADR-0012](0012-secrets-and-credentials.md)          | runtime の secret を Terraform の state に載せず、credential を deploy と apply の 2 系統に分ける                                                                          |
| [ADR-0013](0013-subdomains-and-workers.md)           | 訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる |
| [ADR-0017](0017-deploy-on-check-success.md)          | 本番の Worker を develop の check の成功で deploy し、プレビューの Worker を置かない                                                                                       |

## プレイグラウンドの origin と実行環境

| ADR                                                  | 題                                                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| [ADR-0014](0014-playground-as-one-app.md)            | プレイグラウンドを 1 つのアプリとして play.fukuemon.dev の 1 つの Worker に置く                                              |
| [ADR-0015](0015-playground-origin-boundary.md)       | プレイグラウンドのコードから fukuemon.dev のデータに届かないようにし、他人が用意したコードを訪問者の操作なしに動かさない     |
| [ADR-0016](0016-cross-origin-isolation-scope.md)     | cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す                             |
| [ADR-0018](0018-runtime-packages-and-bridge.md)      | 実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する                        |
| [ADR-0019](0019-playground-projects-as-json.md)      | 記事の埋め込みの初期ファイルと設定を apps/web のビルドが JSON にし、プレイグラウンドが埋め込みの ID で読む                   |
| [ADR-0020](0020-shared-pglite.md)                    | ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する              |
| [ADR-0021](0021-record-http-and-console.md)          | HTTP の流れとコンソールを、実行環境の中の preload とプレビューのスクリプトで記録し、記録の行を端末に出さない                 |
| [ADR-0022](0022-go-sandbox-origin.md)                | 訪問者の Go のプログラムを、別の origin の sandbox の iframe の中の Web Worker で動かし、外への HTTP を送らない              |
| [ADR-0023](0023-shell-pane-with-unkernel.md)         | シェルのペインを、入れ済みの Alpine のイメージで unkernel で動かし、外への HTTP を許したホストだけを取りに行く Worker で通す |
| [ADR-0038](0038-embed-runtimes-for-database-node.md) | 記事の iframe の runtimes に埋め込みの設定の tool を写し、DB を使う Node のプロジェクトには sql を足す                       |
| [ADR-0041](0041-ide-and-shell-bridge.md)             | IDE のファイルとシェルの同期は WebContainers の fs を正とし、WebContainers とシェルの間は HTTP の要求だけを中継する          |
| [ADR-0042](0042-webcontainers-license.md)            | 広告とスポンサーを入れず、StackBlitz に問い合わせずに WebContainers を使う                                                   |
| [ADR-0043](0043-no-input-zoom-on-ios.md)             | iOS と iPadOS の WebKit のときだけ、viewport に maximum-scale=1 を足して入力時の拡大を止める                                 |

## キャンバスとスライド

| ADR                                                  | 題                                                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [ADR-0026](0026-canvas-tools.md)                     | キャンバスを、構成図の draw.io の Embed Mode と、手描きの図の Excalidraw の、別のパスの 2 つのツールにする                                  |
| [ADR-0027](0027-canvas-figures-in-articles.md)       | 記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す |
| [ADR-0028](0028-figures-package.md)                  | 図の名前の規則と、ファイルと URL のパスの形を packages/figures に置く                                                                       |
| [ADR-0029](0029-slides-editor-with-marp.md)          | スライドのエディタを Marp で作り、テーマの CSS からトークンの CSS 変数を参照する                                                            |
| [ADR-0030](0030-published-slides-as-static-pages.md) | 公開するスライドを、ビルドのときに静的な HTML にして /slides/<slug> に置き、記事には iframe で埋め込む                                      |
| [ADR-0031](0031-slides-pager.md)                     | 公開するスライドのページ送りを下の帯に置き、JavaScript が有効なときに全画面の表示とスワイプでの操作を足す                                   |
| [ADR-0032](0032-slides-package.md)                   | スライドのテーマ、テンプレート、Marp の設定、ページを組み立てる関数を packages/slides に置く                                                |
| [ADR-0033](0033-named-documents-per-tool.md)         | キャンバスとスライドのエディタは、ツールごとに名前を付けた複数の図とスライドを IndexedDB に保存する                                         |
| [ADR-0034](0034-document-records-in-two-stores.md)   | 図とスライドを、一覧に出す値と中身の 2 つの object store に分け、訪問者のファイルと別のデータベースに保存する                               |
| [ADR-0039](0039-third-party-assets-in-figures.md)    | `content/figures/` の図に入る第三者のアイコンと書体を、MIT License の対象から外す                                                           |

## AI のエージェントからの操作

| ADR                                                    | 題                                                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| [ADR-0035](0035-ai-operations-with-webmcp.md)          | AI のエージェントからの操作を WebMCP の API で登録し、MCP-B の polyfill と relay でも呼べるようにする                                |
| [ADR-0036](0036-ai-operations-permission.md)           | AI のエージェントからの操作を、ツールごとに 7 日のあいだ保存するスイッチで許可し、消す操作と全体を置き換える操作はページが確認を出す |
| [ADR-0037](0037-ai-operations-for-sql-and-go.md)       | AI のエージェントの SQL の操作は入力欄の SQL と結果の表を変えず、Go の操作は今のファイルを実行する                                   |
| [ADR-0040](0040-ai-operations-without-confirmation.md) | AI のエージェントの、コマンド、SQL、Go を実行する操作とファイルを書く操作は、確認なしで実行する                                      |
