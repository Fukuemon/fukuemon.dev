# context の目次

作業の中で参照する、このリポジトリの規約と事実。変更をマージするまでの手順は [CONTRIBUTING.md](../CONTRIBUTING.md) にある。

- [コードベースの構造](codebase.md) — package とディレクトリの境界、依存規約 1〜5、状態の所有、配置規則と URL 規約の要約と下位文書へのポインタ
- [コードと文書の規約](conventions.md) — コンポーネントの命名とコメント原則、React の書き方、記事・スタイリング・チェック・ADR の各下位文書へのポインタ
- [業務の知識](domain.md) — コンテンツ、記事、形式、シリーズ、contentId、関連などの用語と、コードの識別子との対応。状態と不変条件は概念ごとに domain/ に置く
- [基盤と運用](operations.md) — dev と prod の 2 環境、Terraform と Wrangler の管轄、観測点、戻し方と下位文書へのポインタ
- [技術スタック](tech-stack.md) — 採用ツールの役割とバージョンの所在、不採用ツール、バージョン更新時の確認、新しい package の作り始め
- [テスト](testing.md) — テスト種別ごとの責務、環境条件別テストの副接尾辞と実行ランナー、カバレッジ方針、モックとテストデータの方針

### codebase/

- [コードベースの境界と依存規約](codebase/boundaries.md) — 依存規約 1〜5、`packages/*` の依存方向、`packages/ui` の分類、`node-runtime`・Go 単一 WASM・SQL/PGlite の所有境界、状態の所有
- [配置規則と URL 規約](codebase/placement.md) — apps/web のディレクトリ分割と .astro の islands 規約、packages 切り出し基準、packages/ui・apps/playground・infra の配置、URL 規約

### conventions/

- [ADR の規約](conventions/adr.md) — 無番号ファイル名、2 列の索引、5 セクション書式、ルートと単位の配置、更新・置換・廃止の規約
- [記事と .astro の規約](conventions/articles.md) — .astro ファイルの命名と script 制約、Oxfmt 非対応ファイルの方針、記事原稿と埋め込みの書き方
- [共有設定とチェックの規約](conventions/checks.md) — 共有設定の置き場、チェックの実行点、既存シェルスクリプトの位置付け、自動チェックの除外と抑制理由
- [層と置き場](conventions/code-layers.md) — apps/web と apps/playground の置き場、組み立ての場所、層の責務と参照してよい向き、役割の名前の形、fvsa-rule.mjs に渡す値と規則を外す置き場、共有の層へ移す基準
- [命名の規約](conventions/naming.md) — ファイル名の形と、PascalCase と kebab-case に当てはまらないファイルの例外、問い合わせの関数の動詞の使い分け
- [スタイリングの規約](conventions/styling.md) — apps/web と apps/playground の共通 CSS、`:where()` と `data-*` の状態記述、44×44px の当たり判定、DESIGN.md と `check:raw-values` の除外理由

### domain/

- [コンテンツ](domain/content.md) — 記事の公開の状態の遷移、contentId と関連とシリーズの不変条件、著者がしてはいけないこと

### operations/

- [デプロイ・apply 条件とシークレット](operations/deploy.md) — deploy と apply の条件、deploy-docs.yml の保護確認差分、check-infra.sh、credential の 2 系統と権限
- [レスポンスヘッダ](operations/headers.md) — 5 つの Worker のレスポンスヘッダとリダイレクト設定、cross-origin isolation、CSP、Mermaid と glightbox の unpkg 読み込み方針

### tech-stack/

- [Vite+ の取り決め](tech-stack/vite-plus.md) — vite-plus の利用範囲、タスクキャッシュ、同梱ツールの扱い、packages/ui の Vitest バージョン固定と更新時の確認

### testing/

- [トップの庭の E2E](testing/e2e-garden.md) — トップの庭の testid、SwiftShader での直列実行とタイムアウト特例、Linux 基準スナップショットの再生成手順
- [E2E のテスト](testing/e2e.md) — Playwright の書き方、agent-harness.json 参照、testid、E2E lint と重複モック検査、実行コマンド、テストデータと待ち時間
- [pull request へのエビデンス添付](testing/evidence-pr.md) — gh --attach を使った pull request のスレッド投稿、本文表への反映、撮り直し、添付確認と移行手順
- [エビデンス](testing/evidence.md) — エビデンスを付ける範囲、agent-harness.json の保存先と公開範囲、capture-evidence による撮影ツール・環境、ログインとテストデータ
- [トップ性能計測・環境条件・必須テスト](testing/performance.md) — トップページの Lighthouse とイントロ計測、テスト実行環境条件、vitest --since-last-run の制約、必須テストとテストの書き方

## Design Doc

- [fukuemon.dev PRD](../docs/PRD.md) — 訪問者がコードを書いて動かしながら、技術の仕組みを体系的に学べる個人の技術サイト。記事、シリーズ、記事に埋め込む図と実行環境、プレイグラウンドを提供する（draft）
- [fukuemon.dev Design Doc](../docs/design/DesignDoc.md) — 記事とシリーズの静的サイト、プレイグラウンド、カタログ、ドキュメントサイトの全体像。C4 の L2、モジュールの責務と依存、ホスト名と URL の構成、設計不変量、サイト全体の動きの規則、条件つきで追加する機能の形（draft）
- [執筆アプリ（apps/admin）](../apps/admin/DesignDoc.md) — 運営者がブラウザで記事の下書きを編集し公開するアプリの目的、範囲、画面と API の構成、リクエストの検証、CSP、鍵が漏れたときの影響と停止手順（draft）
- [ドキュメントサイト（apps/docs-site）](../apps/docs-site/DesignDoc.md) — 設計の文書、カタログ、画面仕様書のビューアーを並べて docs.fukuemon.dev から配信するアプリの目的、範囲、ビルドから配信までの流れ、Zensical と配信の制約
- [プレイグラウンド](../apps/playground/DesignDoc.md) — apps/playground の目的、範囲、パスと runtimes、ディレクトリと import の向き、React のツリーと状態の置き場、プロジェクトの読み込み、保存、起動から実行までの流れ、制約（draft）
- [プレビューの中継](../apps/preview/DesignDoc.md) — 別の origin の中継ページと Service Worker の目的、範囲、流れ、メッセージ、制約（draft）
- [実行環境のイメージの配信](../apps/runtime-images/DesignDoc.md) — R2 のイメージを Node の実行環境に返す Worker の目的、範囲、パス、制約（draft）
- [サイト（apps/web）](../apps/web/DesignDoc.md) — fukuemon.dev のページを Astro でビルドするアプリの目的、範囲、原稿からビルドの出力までの流れ、JavaScript なしで読めること、表示の設定、動きの規則の例外（draft）
- [AI からの操作](../docs/design/features/ai-operations/DesignDoc.md) — AI のエージェントに公開する操作の名前と入力と結果、許可のスイッチ、確認の画面、操作の記録の欄、localStorage のキーと期限、登録から実行までの流れ（draft）
- [キャンバス](../docs/design/features/canvas/DesignDoc.md) — draw.io と Excalidraw のツールのパスとページの構成、IndexedDB に保存する図の形、図の一覧の画面、保存と書き出しの流れ、記事の図の置き場と書き方、記事の図をキャンバスで開く流れ（draft）
- [スライド](../docs/design/features/slides/DesignDoc.md) — スライドのエディタのパスと画面、テーマとテンプレートの一覧、packages/slides の関数、保存と書き出し、公開するスライドのビルドとページ送り、記事への埋め込みの書き方（draft）
- [トップの水墨の門と立体の庭](../docs/design/features/top-garden/DesignDoc.md) — トップの水墨の門と立体の庭の目的、範囲、5 つの兄弟機能への分割構成と import の向き、head のスクリプトから場面のバンドルまでの流れ、表示の設定の面、コードに出ない制約（draft）
- [基盤](../infra/DesignDoc.md) — Cloudflare の基盤を Terraform で持つ単位の目的、範囲、bootstrap と本体の分け方、state backend の制約
- [共有の設定（packages/config）](../packages/config/DesignDoc.md) — workspace の package が extends する tsconfig を 1 か所に置くパッケージの目的、範囲、使う側との関係、制約
- [Content Model](../packages/content-model/DesignDoc.md) — 記事とシリーズの schema、安定した識別子 contentId、シリーズの構造のチェック、相互参照のグラフ、ContentRef を持つパッケージの目的、範囲、構成、制約
- [E2E の共有の層（packages/e2e）](../packages/e2e/DesignDoc.md) — アプリの E2E が共有する Playwright の設定、字幕、E2E の lint の規則、画面仕様の撮影のヘルパーを持つパッケージの目的、範囲、使う側との関係、制約
- [Go の実行環境](../packages/go-runtime/DesignDoc.md) — 訪問者の Go のコードを WASM で Web Worker の中で実行し、テストする GoRunner と、WASM のビルドと配信の目的、範囲、構成、制約（draft）
- [Node の実行環境](../packages/node-runtime/DesignDoc.md) — unkernel で訪問者の Node と npm を動かし、ファイル、プロセス、ポート、HTTP とコンソールの記録を store と関数で公開するパッケージの目的、範囲、構成、制約（draft）
- [プレイグラウンドのプロジェクト](../packages/playground-project/DesignDoc.md) — 記事のプロジェクト JSON と playground.json、記事と枠のメッセージの schema、埋め込み ID とパス規則を持つパッケージの目的、範囲、構成、制約（draft）
- [実行環境のブリッジ](../packages/runtime-bridge/DesignDoc.md) — 実行環境を登録するインターフェースと、訪問者の Node のコードの DB の接続を、実行環境の中の中継のプロセスを通してページの PGlite に接続する処理の目的、範囲、構成、制約（draft）
- [SQL の実行環境](../packages/sql-runtime/DesignDoc.md) — PGlite で SQL を実行して結果の形にする処理と、PGlite を Web Worker で動かし、ページで共有して保存する実装の目的、範囲、構成、制約（draft）
- [デザインシステム（packages/ui）](../packages/ui/DesignDoc.md) — トークンとコンポーネントのパッケージの目的、範囲、トークンの層とコードの色の生成の流れ、コンポーネントの置き場、フォーカスの表示と動きの制約、コードと HTTP の流れとコンソールの色
- [挿絵](../packages/ui/src/art/DesignDoc.md) — 挿絵を置く場所、版画風の図柄の生成器から ArtBand までの構成、色と動きと読み上げの制約

## ADR

- [ADR の索引](../docs/adr/index.md)
- [apps/admin の ADR の索引](../apps/admin/adr/index.md)
- [apps/docs-site の ADR の索引](../apps/docs-site/adr/index.md)
- [apps/playground の ADR の索引](../apps/playground/adr/index.md)
- [apps/web の ADR の索引](../apps/web/adr/index.md)
- [infra の ADR の索引](../infra/adr/index.md)
- [packages/content-model の ADR の索引](../packages/content-model/adr/index.md)
- [packages/go-runtime の ADR の索引](../packages/go-runtime/adr/index.md)
- [packages/node-runtime の ADR の索引](../packages/node-runtime/adr/index.md)
- [packages/sql-runtime の ADR の索引](../packages/sql-runtime/adr/index.md)
- [packages/ui の ADR の索引](../packages/ui/adr/index.md)
