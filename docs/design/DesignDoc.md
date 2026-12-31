---
type: design-doc
title: fukuemon.dev Design Doc
description: 記事とシリーズの静的サイト、プレイグラウンド、カタログ、ドキュメントサイトの全体像。C4 の L2、モジュールの責務と依存、ホスト名と URL の構成、設計不変量、サイト全体の動きの規則、条件つきで追加する機能の形
status: draft
governs:
  - pnpm-workspace.yaml
  - apps/*/package.json
  - packages/*/package.json
  - apps/*/wrangler.jsonc
verified_commit: unverified
---

# fukuemon.dev Design Doc

## Overview

fukuemon.dev は、訪問者がコードを書いて動かしながら、技術の仕組みを体系的に学べる個人の技術サイトである。  
訪問者は、シリーズにまとまった記事を読む。運営者（1 名）は、Markdown を書いて push する。  
誰のどの課題を解くかは [PRD](../PRD.md) にある。

実装は pnpm workspace の monorepo にし、Astro のサイト、プレイグラウンド、ドキュメントサイト、実行環境のイメージとプレビューの Worker、UI、Content Model を package に分ける。  
ADR: [docs-and-symlinks](../adr/docs-and-symlinks.md)  
E2E は、開くアプリの `apps/<アプリ>/e2e` に置き、アプリの E2E が共有するものだけを `@fukuemon/e2e` に置く。  
ADR: [e2e-per-app](../adr/e2e-per-app.md)

記事は静的なページとして配信し、React は island として局所に使う。  
apps/web の ADR: [astro-without-starlight](../../apps/web/adr/astro-without-starlight.md)

サイト、プレイグラウンド、ドキュメントサイトは、Cloudflare Workers Static Assets で配信する。  
実行環境のイメージは、Worker が R2 のバケットから返す。  
プレビューの中継ページは Worker が生成し、スクリプトは静的アセットから返す。  
基盤のリソースは Terraform が、deploy は Wrangler が管理する。  
ADR: [terraform-wrangler-boundary](../adr/terraform-wrangler-boundary.md)

## Goals and Non-Goals

### Goals

- 記事の全てをビルドのときに解決し、実行時のサーバーの処理を持たない。
- 記事の識別子と関係を、URL、描画のレイヤ、データソースから独立させる。
- 1 つのアプリを、1 つの Worker と 1 つのホスト名に閉じる。
- 実行環境が求める制約（cross-origin isolation）を、実行環境を埋め込む記事のほかに広げない。
- 公開に関わる Cloudflare の設定を、コードで管理する。

### Non-Goals

- サーバー側の永続的な状態。訪問者の identity を前提にする機能を作らないので、求める機能がない。
- サイト全体の SPA 化。
- 設計不変量のほかに、将来のために先に作っておくもの。
- 実行環境の方式と、プレイグラウンドのツールの設計。実行環境の方式を決める ADR と、[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md) にある。

## Architecture

全体の L1 の図は [PRD の System Context](../PRD.md#system-context) にある。  
次の図は、原稿、UI、文書が monorepo の中でビルドされ、アプリごとの Worker から配信されるまでと、プレイグラウンドの画面が読む実行環境のイメージとプレビューの配信元、未実装の執筆アプリの構成を示す。  
執筆アプリの Worker（`admin.fukuemon.dev`、未実装）は Cloudflare Access を通った運営者のリクエストを受け、GitHub のリポジトリへ記事と下書きを読み書きする。

```mermaid
flowchart TD
    reader["訪問者 (Browser)"] --> site["Worker: fukuemon.dev<br/>Static Assets"]
    reader --> playw["Worker: play.fukuemon.dev<br/>Static Assets"]
    dev["運営者 (Browser)"] --> docsw["Worker: docs.fukuemon.dev<br/>Static Assets"]
    dev -->|"Cloudflare Access"| adminw["Worker: admin.fukuemon.dev<br/>Static Assets と API（未実装）"]
    adminw -->|"記事と下書きの読み書き"| gh["GitHub"]
    playw -->|"ブラウザがイメージを読む"| imagesw["Worker: runtime-images.fukuemon.dev"]
    imagesw -->|"読み取り"| r2[("R2: 実行環境のイメージ")]
    playw -->|"ブラウザが中継ページを読む"| previeww["Worker: preview.fukuemon.dev<br/>Static Assets と中継ページの生成"]

    subgraph repo ["fukuemon.dev monorepo"]
        md["記事の原稿 (Markdown)"] --> web["apps/web (Astro)"]
        cm["packages/content-model"] --> web
        ui["packages/ui"] --> web
        ui --> playapp["apps/playground (Vite)"]
        ui --> sb["Storybook"]
        docs["docs/ (PRD / Design Doc / ADR)"] --> ds["apps/docs-site (Zensical)"]
        infra["infra/ (Terraform)"]
        imagesapp["apps/runtime-images"]
        previewapp["apps/preview"]
    end

    web -->|"astro build と wrangler deploy"| site
    playapp -->|"vite build と wrangler deploy"| playw
    sb -->|"catalog/ に並べる"| ds
    ds -->|"wrangler deploy"| docsw
    imagesapp -->|"wrangler deploy"| imagesw
    previewapp -->|"vite build と wrangler deploy"| previeww
    infra -->|"terraform apply"| cfbase["Zone / custom domain"]
    cfbase -.-> site
    cfbase -.-> playw
    cfbase -.-> docsw
    cfbase -.-> imagesw
    cfbase -.-> previeww
```

| 構成要素                       | 責務                                                                                                                                                             | 対象外                                                                                                                                                                                  | 設計の文書                                                                                                                                                      |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                     | トップ、記事の一覧、記事、シリーズ、プレイグラウンドの一覧のページ。原稿の読み込みと、`ContentRef` への正規化                                                    | トークンとコンポーネントの定義                                                                                                                                                          | [サイト（apps/web）](../../apps/web/DesignDoc.md): ページとビルドの出力、表示の設定、動きの規則の例外                                                           |
| `apps/playground`              | プレイグラウンドのツールのページ（Node の実行環境、SQL、Go）。画面、画面の状態、訪問者のファイルの保存、プロジェクトの JSON の読み込み                           | 実行環境の処理と、`unkernel` への直接の依存                                                                                                                                             | [プレイグラウンド](../../apps/playground/DesignDoc.md): パスと runtimes、ディレクトリ、React のツリーと状態、プロジェクトの読み込み、保存、起動の流れ           |
| `apps/docs-site`               | `docs/` をビルドしたドキュメントサイトの Worker の設定、レスポンスヘッダ、ビルドと配信の script                                                                  | 文書の原本と、Zensical の設定（ルートの `zensical.toml`）                                                                                                                               | [ドキュメントサイト](../../apps/docs-site/DesignDoc.md): 文書とカタログのビルドと配信                                                                           |
| `apps/runtime-images`          | 実行環境のイメージを R2 のバケットから返す Worker。Range リクエストと CORS の処理                                                                                | R2 のバケットの作成と、イメージのアップロード                                                                                                                                           | [イメージを配る Worker](../../apps/runtime-images/README.md): 環境、返すパス                                                                                    |
| `apps/preview`                 | Node のプレビューの中継ページと Service Worker を配信する Worker                                                                                                 | ツールのページの側の中継の処理                                                                                                                                                          | [プレビューの Worker](../../apps/preview/README.md): 環境、配信するパス、ビルドと配信                                                                           |
| `apps/admin`（未実装）         | 運営者向けの執筆アプリ。記事と下書きの一覧、執筆画面、競合時の選択画面、認証とリクエストの検証、GitHub REST API を呼び出す Worker の API、レスポンスヘッダと CSP | 公開記事のビルドと配信、記事とシリーズの schema、基盤と Access の Terraform 定義、`article-gate` とブランチ保護、訪問者向けの認証、図・スライド・教材の編集、記事の削除と改名、予約公開 | [執筆アプリ（apps/admin）](../../apps/admin/DesignDoc.md): 運営者がブラウザで記事の下書きを編集し公開するアプリの画面、API、リクエストの検証、CSP、鍵の停止手順 |
| `@fukuemon/ui`                 | トークン、Base と Case のコンポーネント、挿絵、コードの配色、カタログ                                                                                            | ページと原稿                                                                                                                                                                            | [UI](../../packages/ui/DesignDoc.md): トークン、コンポーネント、カタログ                                                                                        |
| `@fukuemon/content-model`      | 記事とシリーズの schema、`ContentRef`、関係グラフの構築と検証、シリーズの読む順の検証                                                                            | Astro への依存                                                                                                                                                                          | [Content Model](../../packages/content-model/DesignDoc.md): schema、`contentId`、関係グラフ、`ContentRef` への正規化                                            |
| `@fukuemon/playground-project` | 記事に埋め込む実行環境のプロジェクトの JSON、設定ファイル、記事と埋め込み枠のメッセージの型、バージョン、検証の schema                                           | JSON を出力・読み込む処理、メッセージの送受信と送信元の確認                                                                                                                             | [プレイグラウンドのプロジェクト](../../packages/playground-project/DesignDoc.md): プロジェクトの JSON、`playground.json`、記事と埋め込み枠のメッセージの schema |
| `@fukuemon/sql-runtime`        | PGlite で SQL を実行して結果の形にする関数、`SqlDatabase` の型、PGlite を Web Worker で動かす `SqlDatabase` の実装                                               | 画面と、React への依存                                                                                                                                                                  | [SQL の実行環境](../../packages/sql-runtime/DesignDoc.md): `SqlDatabase`、Web Worker の PGlite、要求のキュー、DB の保存                                         |
| `@fukuemon/node-runtime`       | Node の実行環境。unkernel の起動、記録の store、ファイルとプロセスの操作                                                                                         | 画面と、React への依存                                                                                                                                                                  | [Node の実行環境](../../packages/node-runtime/DesignDoc.md): `NodeRuntime`、unkernel に閉じる処理、HTTP とコンソールの記録                                      |
| `@fukuemon/go-runtime`         | Go のコードを実行する処理                                                                                                                                        | 画面と、React への依存                                                                                                                                                                  | [Go の実行環境](../../packages/go-runtime/DesignDoc.md): `GoRunner`、実行とテストの範囲、WASM のビルドと配信                                                    |
| `@fukuemon/runtime-bridge`     | 実行環境の間の要求のブリッジ                                                                                                                                     | 画面と、React への依存                                                                                                                                                                  | [実行環境のブリッジ](../../packages/runtime-bridge/DesignDoc.md): 実行環境を登録するインターフェース、DB の中継の行の形式                                       |
| `@fukuemon/config`             | tsconfig の共有の設定                                                                                                                                            | 無い                                                                                                                                                                                    | [共有の設定](../../packages/config/DesignDoc.md): 共有の tsconfig                                                                                               |
| `@fukuemon/e2e`                | アプリの E2E が共有する字幕の関数、E2E の lint の規則、Playwright の設定の関数                                                                                   | E2E のテストと、アプリのコードへの依存                                                                                                                                                  | [E2E の共有の層](../../packages/e2e/DesignDoc.md): Playwright の設定の関数、字幕の関数、E2E の lint の規則                                                      |
| `infra/`                       | Zone、Workers の custom domain、Terraform の state と実行環境のイメージを置く R2 のバケット                                                                      | Worker の script と静的なアセット                                                                                                                                                       | [基盤](../../infra/DesignDoc.md): Terraform の構成、state backend                                                                                               |

機能ごとの設計は次の文書にある。

- [トップの庭](features/top-garden/DesignDoc.md): 水墨の門、庭、季節と時間帯、表示の設定の面
- [プレイグラウンドのコードの実行環境](features/playground-code/DesignDoc.md): ペインと実行環境の対応、origin と配信、要求の流れ、起動と読み込みの順、状態とコードの置き場
- [キャンバス](features/canvas/DesignDoc.md): ツールのパス、保存する図の形、図の一覧、記事の図の置き場と書き方
- [スライド](features/slides/DesignDoc.md): エディタのパスと画面、テーマとテンプレート、`@fukuemon/slides` の関数、公開するスライドのビルドとページ送り

## Deployment

### インフラ構成

各アプリは、アプリごとの Cloudflare Worker から配信する。  
環境ごとの構成とホスト名を分けた理由は [インフラの構成](../guide/infrastructure.md#インフラ構成) にある。  
ビルドから配信までの構成は [Architecture](#architecture) の図に、割り当てるホスト名とアクセスできる人は [ホスト名](#ホスト名) にある。

### リソースの管理方法

基盤のリソースを Terraform が、deploy を Wrangler が管理する。  
ADR: [terraform-wrangler-boundary](../adr/terraform-wrangler-boundary.md)  
配信と apply の流れは [インフラの構成](../guide/infrastructure.md#リソースの管理方法) に、Terraform の設計と制約は [基盤の Design Doc](../../infra/DesignDoc.md) にある。

## Design

### 運営とリポジトリの公開

- 運営者は 1 名である。レビューによる職務の分離が成り立たないので、規約は自動でチェックできる形にする。この条件は動かせない。
- リポジトリは公開である。account ID と zone ID を、文書とコードに書かない。この条件は動かせない。

### 訪問者の状態とサーバーの処理

- サーバー側の永続的な状態を持たず、訪問者向けの動的な機能は、静的な生成とブラウザの中の処理で表せる範囲に限る。この条件は動かせない。
  - 運営者だけが使う執筆アプリ（`admin.fukuemon.dev`、未実装）は静的アセットの配信以外の処理を行う例外とし、記事と下書きの状態は GitHub が持つ。
  - `runtime-images.fukuemon.dev` と `preview.fukuemon.dev` も例外とする。  
    静的アセットの配信以外の処理を許可する Worker は、この 2 つと執筆アプリの Worker に限り、いずれも訪問者の状態を持たない。
    - `runtime-images.fukuemon.dev` は、イメージの配信と、許可したホストへの HTTP 取得を認める。  
      許可したホストへの HTTP 取得は未実装である。
    - `preview.fukuemon.dev` は、Node のプレビューの中継ページとスクリプトを配信する。
  - ADR: [no-reader-identity](../adr/no-reader-identity.md)
- 記事のページでブラウザが動かす処理は、どれもブラウザの中で閉じ、サーバーへ問い合わせない。

### 記事と原稿

- 日本語の技術文書を主とし、本文には Latin の技術用語が頻繁に現れる。この条件は動かせない。

#### 運営者が書くファイル

運営者は、記事、図、記事に埋め込む実行環境のプロジェクトを、`apps/web/src/content/` の下に Markdown とファイルで置く。  
置き場と書き方は [context/conventions.md](../../context/conventions.md) に、キャンバスの図の形は [キャンバスの Design Doc の「記事の図」](features/canvas/DesignDoc.md#記事の図) に、プロジェクトの形は [プレイグラウンドのプロジェクトの Design Doc](../../packages/playground-project/DesignDoc.md) にある。  
ビルドの出力は [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md#ビルドの出力) にある。

### パッケージの依存

次の図は、package の間の依存の向きを示す。

```mermaid
flowchart TD
    web["apps/web"] --> ui["@fukuemon/ui"]
    play["apps/playground"] --> ui
    web --> cm["@fukuemon/content-model"]
    web --> pp["@fukuemon/playground-project"]
    play --> pp
    play --> sqlrt["@fukuemon/sql-runtime"]
    play --> nodert["@fukuemon/node-runtime"]
    play --> bridge["@fukuemon/runtime-bridge"]
    bridge --> nodert
    bridge --> sqlrt
    web -. "サイトの E2E（apps/web/e2e）が共有の関数を使う" .-> e2e["@fukuemon/e2e"]
```

ADR: [runtime-packages-and-bridge](../adr/runtime-packages-and-bridge.md)

依存してよい向き、禁止する依存、チェックの手段は [context/codebase.md](../../context/codebase.md#dependency-rules) にある。

### ホスト名と URL

#### ホスト名

1 つのアプリを、1 つの Worker と 1 つのホスト名に割り当てる。  
ADR: [subdomains-and-workers](../adr/subdomains-and-workers.md)

プレイグラウンドは 1 つのアプリ（`apps/playground`）で、全てのツールを `play.fukuemon.dev` に置く。  
cross-origin isolation のヘッダは、コードの実行環境のパス（`/code/*`）にだけ返す。  
ADR: [cross-origin-isolation-scope](../adr/cross-origin-isolation-scope.md)  
ツールのパスは、[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#アプリとパス) にある。

| ホスト名                      | 置くもの                                                                                | アクセスできる人                                       |
| ----------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `fukuemon.dev`                | トップ、記事、シリーズ、プレイグラウンドの一覧                                          | 誰でも                                                 |
| `play.fukuemon.dev`           | プレイグラウンドの全てのツール                                                          | 誰でも                                                 |
| `runtime-images.fukuemon.dev` | 実行環境のイメージ                                                                      | 誰でも                                                 |
| `preview.fukuemon.dev`        | Node のプレビューの中継ページと Service Worker                                          | 誰でも。中継ページは検索エンジンにインデックスさせない |
| `docs.fukuemon.dev`           | ドキュメントサイト、`catalog/` のカタログ、`screens/` の画面仕様書の 3 ペインビューアー | 誰でも。検索エンジンにインデックスさせない             |
| `admin.fukuemon.dev`          | 執筆アプリ（未実装）                                                                    | 運営者だけ。Cloudflare Access のログインを通って使う   |

本番に配信しているかは、[インフラの構成](../guide/infrastructure.md#インフラ構成) にある。

ドキュメントサイトのビルドの方法と、公開する URL は、次の ADR にある。  
apps/docs-site の ADR: [zensical-with-catalog](../../apps/docs-site/adr/zensical-with-catalog.md)

#### URL の構成

`fukuemon.dev` の URL は次のとおり。  
ADR: [single-content-type](../adr/single-content-type.md)

| URL                                                      | 中身                                                                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `/`                                                      | トップ。プロフィールを兼ねる                                                     |
| `/articles`                                              | 記事の一覧                                                                       |
| `/articles/<slug>`                                       | シリーズに入れない記事                                                           |
| `/articles/<series>/<slug>`                              | シリーズの中の記事                                                               |
| `/series/<series>`                                       | シリーズのページ。タイトル、説明、読む順の記事の一覧                             |
| `/playground`                                            | プレイグラウンドの一覧。ツールは、`play.fukuemon.dev` に置く                     |
| `/playground-projects/<contentId>/<埋め込みの名前>.json` | 記事に埋め込む実行環境のプロジェクト。`play.fukuemon.dev` のツールのページが読む |
| `/figures/<名前>.<ツール>.svg`                           | 記事の図の、元データ入りの SVG。`play.fukuemon.dev` のキャンバスのツールが読む   |
| `/rss.xml`                                               | RSS                                                                              |

描画の実装の詳細を URL に含めない。  
URL の規約は [context/codebase/placement.md](../../context/codebase/placement.md#url) にある。

### 将来の変更への備え

#### 設計不変量

将来を可能にしているのは、次のとおり。  
依存規約の本文は [context/codebase.md](../../context/codebase.md#dependency-rules) にある。  
変えるときは ADR を書く。

| #   | 不変量                                                                                                                                                                               | 何を可能にするか                                                                  | 根拠                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `contentId` の不変。[context/domain/content.md](../../context/domain/content.md#prohibitions) の取り決め                                                                             | URL を改名しても関係が切れない。将来の主キーになる                                | [packages/content-model の content-id](../../packages/content-model/adr/content-id.md)                                                                                               |
| 2   | 関連の片方向の辺。[context/domain/content.md](../../context/domain/content.md#invariants) の取り決め                                                                                 | 書き忘れによる不整合が起きない。関係のテーブルへそのまま写せる                    | [packages/content-model の related-as-one-way-edges](../../packages/content-model/adr/related-as-one-way-edges.md)                                                                   |
| 3   | 依存規約 1。ページとコンポーネントは `astro:content` を直接参照しない                                                                                                                | ページの実装がデータソースに依存しない                                            | [apps/web の content-loader-and-lib-content](../../apps/web/adr/content-loader-and-lib-content.md)                                                                                   |
| 4   | 依存規約 2。`@fukuemon/content-model` は Astro に依存しない                                                                                                                          | Astro なしで単体テストできる。別の消費者から再利用できる                          | [packages/content-model の astro-independence](../../packages/content-model/adr/astro-independence.md)                                                                               |
| 5   | 画面の色、字、余白は、`@fukuemon/ui` のトークンから取る。画面のコードに値を直接書かない。例外は、薄墨の背景の濃さ（16%）と、一覧の本文の後ろの紙の色（ライト 60%、ダーク 42%）である | 配色と版面を、トークンの変更だけで変えられる                                      | [packages/ui の tokens-of-fukuemon-dev](../../packages/ui/adr/tokens-of-fukuemon-dev.md)、[apps/web の ink-background-as-css-mask](../../apps/web/adr/ink-background-as-css-mask.md) |
| 6   | 1 つの Cloudflare のリソースを、Terraform と Wrangler の両方から管理しない                                                                                                           | 二重の管理で差分が互いに打ち消されることがない                                    | [terraform-wrangler-boundary](../adr/terraform-wrangler-boundary.md)                                                                                                                 |
| 7   | `fukuemon.dev` の全体には、cross-origin isolation のヘッダを返さない。返すのは、isolation を求める実行環境を埋め込む記事の URL だけにする                                            | 全体に適用すると外部の埋め込みが一律に動かなくなる。影響を局所に閉じる            | [cross-origin-isolation-scope](../adr/cross-origin-isolation-scope.md)                                                                                                               |
| 8   | 種別を増やさない。構成は記事の形式で、分類での絞り込みは URL パラメータで表す                                                                                                        | 一覧と URL が種別の数に応じて増えない。分類の組み合わせをページとして書き出さない | [single-content-type](../adr/single-content-type.md)                                                                                                                                 |

#### 判断の優先順位

設計で迷ったときは、次の順に優先する。

1. 一貫性（全てのページで同じ規約が成り立つ）
2. 保守性（1 名で維持できる）
3. パフォーマンス
4. 開発体験
5. 将来の拡張性

将来を可能にしているのは設計不変量であり、先に実装しておくことではない。

#### 条件つきで追加する機能の形

[PRD の Lower-Priority Goals](../PRD.md#lower-priority-goals) の条件が成り立ったときは、次の形で追加する。

- 手順の形式の記事は、記事の形式の値を追加して作る。種別と URL を増やさない。
- キャンバスの図とスライドは、種別を増やさずに追加する。
- キャンバスとスライドのエディタは、プレイグラウンドのツールとして、`play.fukuemon.dev` に追加する。Worker とホスト名を増やさない。
  - ADR: [subdomains-and-workers](../adr/subdomains-and-workers.md)
- 記事のあいだの関連の表示は、Content Model の関係グラフから生成する。
- 分類での絞り込みは、URL パラメータで絞り込む island にする。ページと索引のページは増やさない。
- 本文の検索は、ビルドのときに作る索引と、クライアントの検索にする。
- コメントは、バックエンドを持たない外部のサービスで追加する。
- 問い合わせのフォームの送信を受けるインターフェースは、同じ Worker への POST 1 本にする。
  - データを保持するリソースが Terraform の管轄に加わる。
  - Terraform から Wrangler へ値を渡す方法は、[context/operations.md](../../context/operations.md#terraform-と-wrangler-の管轄) の条件のとおりに定める。

ADR: [no-reader-identity](../adr/no-reader-identity.md)

### 動き

**動きは、状態の変化を伝えるときだけに使う**。  
規則はサイト全体で共通である。

- 位置を動かさない。位置が動くと、罫の位置が確定するまで読み始められない。
- 動きのために配る JavaScript は 0 バイトにする。
- 5 秒を超えて続く動きは、5 秒以内に止める。WCAG 2.2 の 2.2.2 は、自動で始まり、5 秒を超えて続き、ほかの内容と並んで出る動きに、止める手段を求める。
  - 出典: [Understanding SC 2.2.2: Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)

処理中の印（`Button` の読み込み中と `Loading`）は、5 秒以内に止める規則の例外にする。  
印は、利用者が待っている処理が終わると消えるためである。

位置を動かさない規則の例外の範囲と止める手段は、[サイト（apps/web）の Design Doc の「動きの規則の例外」](../../apps/web/DesignDoc.md#動きの規則の例外) にある。

packages/ui の ADR: [radius-shadow-and-stitch](../../packages/ui/adr/radius-shadow-and-stitch.md)

動きの長さと付けない所は [デザインシステム（packages/ui）の Design Doc の「動き」](../../packages/ui/DesignDoc.md#動き) にある。  
動きを付ける操作、動きの時間と緩急のトークン、OS で動きを減らす設定にした訪問者への止め方は [デザインシステムのトークンの文書](../../packages/ui/design/tokens.md#レイアウト区切り重なり動き) にある。

### 配信

deploy と apply の条件は [context/operations/deploy.md](../../context/operations/deploy.md#deployment-conditions) にある。  
ドキュメントサイトの deploy の条件は、[apps/docs-site の zensical-with-catalog](../../apps/docs-site/adr/zensical-with-catalog.md) にある。

### 検証

- E2E は、配信した状態のサイトを、ブラウザで操作して確認する。サイトのコードを import しない。
- E2E は、録画と字幕のエビデンスを撮れる形で書く。
- テストの種類と保証の範囲、spec の置き場は [context/testing.md](../../context/testing.md) にある。

## Repository Layout

```text
.
├── apps/
│   ├── web/            記事とシリーズのサイト（fukuemon.dev）
│   ├── playground/     プレイグラウンドのツール（play.fukuemon.dev）
│   ├── docs-site/      ドキュメントサイト（docs.fukuemon.dev）
│   ├── runtime-images/ 実行環境のイメージの配信（runtime-images.fukuemon.dev）
│   └── preview/        プレビューの中継（preview.fukuemon.dev）
├── packages/
│   ├── ui/
│   ├── content-model/
│   ├── playground-project/
│   ├── runtime-bridge/
│   ├── node-runtime/
│   ├── sql-runtime/
│   ├── go-runtime/
│   ├── config/
│   └── e2e/
├── infra/              Cloudflare の基盤（Terraform）
├── docs/               PRD、Design Doc、ADR
├── context/            エージェントと開発者が読む規約
└── scripts/            ルートのチェックとビルドの script
```

package とディレクトリの境界は [context/codebase.md の Module Boundaries](../../context/codebase.md#module-boundaries) に、新しいコードの置き場は [Placement Rules](../../context/codebase.md#placement-rules) にある。  
機能ごとの Design Doc を指すシンボリックリンクの置き場は、次の ADR にある。  
ADR: [docs-and-symlinks](../adr/docs-and-symlinks.md)
