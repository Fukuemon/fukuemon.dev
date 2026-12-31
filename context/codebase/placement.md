---
type: context
title: 配置規則と URL 規約
description: apps/web のディレクトリ分割と .astro の islands 規約、packages 切り出し基準、packages/ui・apps/playground・infra の配置、URL 規約
status: stable
governs:
  - apps/web/src/
  - apps/playground/src/
  - packages/
  - infra/
verified_commit: d1ef8411
---

# 配置規則と URL 規約

リポジトリ全体の要約は [コードベースの構造](../codebase.md) に、依存規約と所有境界は [コードベースの境界と依存規約](boundaries.md) にある。

## apps/web

### ディレクトリ分割

`apps/web/src/` のディレクトリは共有の度合いで分けず、そのディレクトリが答える問いで分ける。

- `pages/`: この URL が何か。画面が増えたら 1 ファイル増える。
- `layouts/`: このページの外枠が何か。セクションが増えたときだけ増える。
- `features/`: このセクションが何をする場所か。セクションが増えたときだけ増える。
- `shared/`: 2 つ以上の機能かレイアウトが使い、業務の知識を持たない部品と処理は何か。1 つの feature でしか使わなくなったら、その feature へ移す。ビルド後に出力を加工する Astro の integration（`fonts/subset-fonts.ts`）と rehype プラグインも置く。
- `infrastructure/`: 記事とシリーズがどこから来るか。`astro:content` を扱うのは、`infrastructure/` と `content.config.ts` だけにする。
- `domain/`: 記事の一覧、ページ、つながりをどう計算するか。I/O を持たない。
- `content/`: 記事とシリーズの原稿がどこにあるか。原稿の書き方は [記事と .astro の規約](../conventions/articles.md#記事の本文) にある。
- `styles/`: サイト全体に適用するスタイリングが何か。

`features/` の中も同じ軸で分ける。

- feature の中は関心ごとのディレクトリで分け、実装種別のディレクトリ（`components/`、`hooks/`、`utils/`、`types/`、`constants/`）を作らない。
- hook は使うコンポーネントの隣か、同じ関心ごとのモジュールの隣に置く。
- feature 内のディレクトリに他の feature と同じ名前を付けない。
  - Oxlint は `../<他 feature 名>/` の import を feature 間参照として止める。
- feature とディレクトリごとの re-export 用 `index.ts` を作らず、ファイルを直接 import する。package のエントリーポイント（`packages/*/src/index.ts`）は残す。
- 表示設定の型と読み書き関数は `layouts/` と 2 つ以上の機能が参照するため、`shared/site-settings/settings.ts` に置く。トップの設定の面と歯車のボタンは `features/site-settings/` に置く。

### .astro の islands 規約

- island の framework は React の 1 つに絞る。
  - 2 つ混ぜると、hydrate するページで両方のランタイムを配信することになる。
- island は静的な HTML で表現できないものにだけ使う。追加するときは静的では実現できないことを根拠にする。
- island のデータ取得は `pages/` か `layouts/` が行い、island は素の props（文字列・数値・配列・素のオブジェクト）だけを受け取る。
  - Astro は関数と React 要素をシリアライズできないため渡さない。静的な中身は `children` で渡す。
- `.astro` と `.tsx` は技術で分けず同じディレクトリに置く。JavaScript を配信するかは拡張子と `client:*` で見分ける。
- island のテストは island の隣に置き、1 つの feature 内で複数の island にまたがるモジュールはその feature の直下に置く。

## packages

package を切り出すのは、次のどちらかに当てはまるときとする。

- 2 つ以上の利用元が実在する。
- 利用側と別の理由で変更される。

利用元が 1 つでも、独自のバージョン・テスト・変更理由を持つものは package にする。  
利用元が 1 つで変更理由も利用側と同じなら、切り出さない。

### packages/ui

- デザインシステムの文書は `packages/ui/DESIGN.md` と `packages/ui/design/` の `tokens.md`、`components.md`、`catalog.md` に置く。
- トークンは `packages/ui/src/tokens/` の DTCG の JSON（`base.tokens.json`、`app.tokens.json`、`app-dark.tokens.json`）に置き、`app.gen.css` を生成する。ダークの割り当ては `app-dark.css` に置く。
- コンポーネントは Base を `packages/ui/src/base/<名前>/` に、Case を `packages/ui/src/case/<名前>/` に置き、story とテストを同じディレクトリに置く。
- React に依存しないブラウザ判定と設定の関数は `packages/ui/src/platform/` に置き、サブパス export で公開する。
  - ページ読み込み初期のスクリプトが React コンポーネントを読み込まずに呼び出せるようにするため。
- 署名の SVG（`sign.svg`）、変換関数（`sign.ts`）、ライセンス表記（`OFL.txt`）は `packages/ui/src/sign/` に置く。サブパス export（`@fukuemon/ui/sign`、`@fukuemon/ui/sign.svg`）で公開する。
- カタログはドキュメントサイトの `catalog/` に配置し、Worker 設定とレスポンスヘッダは `apps/docs-site/` に置く。

## apps/playground

- `apps/playground/vite.config.ts` は `apps/playground/` 配下で `index.html` を持つディレクトリ（`code/`、`licenses/` など）を動的に読み込み、ビルドの入力にする。
- `apps/playground/src/` の機能どうしは import しない。`oxlint.config.ts` の `fvsa/layer-dependencies` が検査する。
- 2 つ以上の機能が使うコードは、種類の合う層（`infrastructure/`、`domain/`、`shared/`）に置く。基準は [層と置き場](../conventions/code-layers.md) にある。
- `apps/playground/src/features/ide/` の配下にコードを置くときは、`features/ide/` の直下にファイルを置かず、`layout/`、各ペインのディレクトリ、`state/`、`session/` に分ける。
  - `oxlint.config.ts` の `fvsa/layer-dependencies` は `features/ide/` 直下のファイルをエラーにする。
- 外部のエージェントへ操作を公開する共通処理、許可の画面（スイッチと確認の画面）、操作の記録の欄は、`apps/playground/src/shared/ai-operations/` に役割ごとのファイルとしてまとめて置く。
  - 全ツール横断の共通機能のため `shared/` の例外とする（[AI からの操作](../../docs/design/features/ai-operations/DesignDoc.md#コードの置き場)）。

## infra

- `.tf` のファイル名は `provider.tf`、`<対象>.tf`、`vars.tf` の 3 種にそろえる。
  - 出典: [Cloudflare Terraform Best Practices](https://developers.cloudflare.com/terraform/advanced-topics/best-practices/)
- DNS レコードの `.tf` は置かない。
  - `cloudflare_workers_custom_domain` が apex レコードを管理するため衝突する。custom domain が管理しないレコード（MX・TXT など）が必要になるまで `dns.tf` を作らない。
- `modules/` は同じ構成が 2 箇所以上に実在するまで作らない。
- 環境をディレクトリで分けない（方針は [operations.md](../operations.md#environments) にある）。
- `infra/` の Terraform はルートの script（`pnpm run infra:plan` など）から実行する。

## URL

URL の一覧は [docs/design/DesignDoc.md](../../docs/design/DesignDoc.md#url-の構成) にある。

- ADR: [コンテンツの種別を記事の 1 つにし、構成を記事の形式で表す](../../docs/adr/single-content-type.md)

- URL を `/docs/` 配下に入れず、描画の実装詳細を URL に含めない。
- 古いサイトの URL（`/blog`、`/labs/<path>` など）はリダイレクトせず、`apps/web/public/_redirects` を置かない。
  - `play.fukuemon.dev` の `/` のリダイレクトは [operations/headers.md](../operations/headers.md) にある。
- `/playground` はプレイグラウンドの一覧に使い、ツールは `play.fukuemon.dev` に置く。
  - ADR: [訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる](../../docs/adr/subdomains-and-workers.md)
- cross-origin isolation のヘッダは、Node 実行環境のパスとそれを埋め込む記事の URL にだけ返す。
  - ADR: [cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す](../../docs/adr/cross-origin-isolation-scope.md)
- `/playground-projects/*` は記事に埋め込む実行環境プロジェクトの JSON に使う。
