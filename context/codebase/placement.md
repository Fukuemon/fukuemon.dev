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
verified_commit: 3179802f
---

# 配置規則と URL 規約

リポジトリ全体の要約は [コードベースの構造](../codebase.md) に、依存規約と所有境界は [コードベースの境界と依存規約](boundaries.md) にある。

## apps/web

### ディレクトリ分割

`apps/web/src/` のディレクトリは共有の度合いで分けず、そのディレクトリが答える問いで分ける。

- `pages/`: この URL が何か。画面が増えたら 1 ファイル増える。
- `layouts/`: このページの外枠が何か。セクションが増えたときだけ増える。
- `features/`: このセクションが何をする所か。セクションが増えたときだけ増える。
- `shared/`: 2 つ以上の機能かレイアウトが使い、業務の知識を持たない部品と処理は何か。1 つの feature でしか使わなくなったら、その feature へ移す。ビルド後に出力を加工する Astro の integration（`fonts/subset-fonts.ts`）と rehype のプラグインも置く。
- `data/`: 記事とシリーズがどこから来るか。`astro:content` に触れるのは、`data/` と `content.config.ts` だけにする。
- `domain/`: 記事の一覧、ページ、つながりをどう計算するか。I/O を持たない。
- `content/`: 記事とシリーズの原稿がどこにあるか。原稿の書き方は [記事と .astro の規約](../conventions/articles.md#記事の本文) にある。
- `styles/`: サイト全体に掛かるスタイリングが何か。

`features/` の中も同じ軸で分ける。

- feature の中は関心ごとのディレクトリで分け、実装種別のディレクトリ（`components/`、`hooks/`、`utils/`、`types/`、`constants/`）を作らない。
- hook は使うコンポーネントの隣か、同じ関心ごとのモジュールの隣に置く。
- feature 内のディレクトリに他 feature と同じ名前を付けない。Oxlint は `../<他 feature 名>/` の import を feature 間参照として止める。
- feature とディレクトリごとの re-export 用 `index.ts` を作らず、ファイルを直接 import する。package のエントリーポイント（`packages/*/src/index.ts`）は残す。
- 表示設定の型と読み書き関数は `layouts/` と 2 つ以上の機能が読むため、`shared/site-settings/settings.ts` に置く。トップの設定の面と歯車のボタンは `features/site-settings/` に置く。

### .astro の islands 規約

- island の framework は React の 1 つに絞る。2 つ混ぜると hydrate するページで両方のランタイムを配信することになる。
- island は静的な HTML で表現できないものにだけ使う。追加するときは静的では実現できないことを根拠にする。
- island のデータ取得は `pages/` か `layouts/` が行い、island は素の props（文字列・数値・配列・素のオブジェクト）だけを受ける。
  - Astro は関数と React 要素を直列化できないため渡さない。静的な中身は `children` で渡す。
- `.astro` と `.tsx` は技術で分けず同じディレクトリに置く。JavaScript を配信するかは拡張子と `client:*` で見分ける。
- island のテストは island の隣に置き、1 つの feature 内で複数の島がまたぐモジュールはその feature の直下に置く。

## packages

package を切り出すのは、次のどちらかが成り立つときにする。

- 2 つ以上の消費者が実在する。
- 消費する側と別の理由で変わる。

消費者が 1 つでも、自分のバージョン・テスト・変更理由を持つものは package にする。  
消費者が 1 つで変更理由も消費する側と同じなら、切り出さない。

### packages/ui

- デザインシステムの文書は `packages/ui/DESIGN.md` と `packages/ui/design/` の `tokens.md`、`components.md`、`catalog.md` に置く。
- トークンの 3 層は `packages/ui/src/tokens/` の `primitive.css`、`semantic.css`、`semantic-dark.css`、`theme.css` に置く。
- 使う側の Tailwind CSS にクラスを走査させる `@source` は `packages/ui/src/sources.css` に置く。
- コンポーネントは Base を `packages/ui/src/base/<名前>/` に、Case を `packages/ui/src/case/<名前>/` に置き、story とテストを同じディレクトリに置く。
- React に依存しないブラウザ判定と設定の関数は `packages/ui/src/platform/` に置き、サブパス export で配る。ページ読み込み初期のスクリプトが React コンポーネントを読まずに呼べるようにするため。
- カタログはドキュメントサイトの `catalog/` に並べ、Worker 設定とレスポンスヘッダは `apps/docs-site/` に置く。

## apps/playground

- ツールのページのディレクトリどうしは import しない。
  - 対象は `apps/playground/` の下で `index.html` を持つディレクトリと同名の `apps/playground/src/` 配下（`node/`、`sql/`、`go/` など）である。Oxlint と `apps/playground/vite.config.ts` が動的に読む。
  - 2 つ以上のツールが使うものは関心ごとのディレクトリに置く。
- ツールのページの中のディレクトリに他ツールと同じ名前を付けない。Oxlint は `../<他ツール名>/` をツール間参照として止める。
- `@webcontainer/api` の import は `packages/node-runtime/src/webcontainer/` の外では Oxlint が止める。
- 外部のエージェントへ操作を公開する共通の処理、許可の画面（スイッチと確認の画面）、操作の記録の欄は、`apps/playground/src/shared/ai-operations/` に役割ごとのファイルで一緒に置く。全ツール横断の共通機能のため `shared/` の例外とする（[AI からの操作](../../docs/design/features/ai-operations/DesignDoc.md#コードの置き場)）。

## infra

- `.tf` のファイル名は `provider.tf`、`<対象>.tf`、`vars.tf` の 3 種にそろえる。
  - 出典: [Cloudflare Terraform Best Practices](https://developers.cloudflare.com/terraform/advanced-topics/best-practices/)
- DNS レコードの `.tf` を置かない。`cloudflare_workers_custom_domain` が apex レコードを管理するため衝突する。custom domain が管理しないレコード（MX・TXT など）が要るまで `dns.tf` を作らない。
- `modules/` は同じ形が 2 箇所以上に実在するまで作らない。
- 環境をディレクトリで分けない（方針は [operations.md](../operations.md#environments) にある）。
- `infra/` の Terraform はルートの script（`pnpm run infra:plan` など）から実行する。

## URL

URL の一覧は [docs/design/DesignDoc.md](../../docs/design/DesignDoc.md#url-の構成) にある。

- ADR: [コンテンツの種別を記事の 1 つにし、構成を記事の形式で表す](../../docs/adr/single-content-type.md)

- `/docs/` の配下に入れず、描画の実装詳細を URL に出さない。
- 古いサイトの URL（`/blog`、`/labs/<path>` など）は転送せず、`apps/web/public/_redirects` を置かない。
  - `play.fukuemon.dev` の `/` のリダイレクトは [operations/headers.md](../operations/headers.md) にある。
- `/playground` はプレイグラウンドの一覧に使い、ツールは `play.fukuemon.dev` に置く。cross-origin isolation のヘッダは Node 実行環境のパスとそれを埋め込む記事の URL にだけ返す。
  - ADR: [訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる](../../docs/adr/subdomains-and-workers.md)
  - ADR: [cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す](../../docs/adr/cross-origin-isolation-scope.md)
- `/playground-projects/*` は記事に埋め込む実行環境プロジェクトの JSON に使う。
