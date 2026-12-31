---
type: context
title: コードベースの境界と依存規約
description: 依存規約 1〜5、`packages/*` の依存方向、`packages/ui` の分類、`node-runtime`・Go 単一 WASM・SQL/PGlite の所有境界、状態の所有
status: stable
governs:
  - pnpm-workspace.yaml
  - apps/web/src/
  - apps/playground/src/
  - packages/
  - oxlint.config.ts
verified_commit: 84353119
---

# コードベースの境界と依存規約

リポジトリ全体の要約は [コードベースの構造](../codebase.md) に、配置規則と URL 規約は [配置規則と URL 規約](placement.md) にある。

## Module Boundaries

- 共有の設定は、tsconfig を `@fukuemon/config` に、Oxlint の設定をルートの `oxlint.config.ts` に、vitest の設定を各 package に置く。
- `infra/` はどこからも import されないため、`packages/` に入れず workspace の package にもしない。
- `apps/` には 1 つの Worker に deploy するアプリを 1 つずつ置く（`apps/web`、`apps/playground`、`apps/docs-site`、`apps/runtime-images`、`apps/preview`）。
  - ADR: [訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる](../../docs/adr/subdomains-and-workers.md)
- ドキュメントサイトの `zensical.toml` と Python の依存（`pyproject.toml`、`uv.lock`）はルートに置く。Zensical が設定ファイル外の `docs/` を読まないため。
- ルートの `scripts/` が使い、テストで検証する処理は、`src/` の外の `apps/web/scripts/` に置く（`lighthouse-judge.ts`）。ルートの `scripts/` には Vitest がないため。

## Dependency Rules

依存規約は 5 つあり、規約 1 と規約 2 が描画レイヤの差し替えとデータソースの移行を成り立たせ、規約 3 から規約 5 がその境界を保つ。  
Oxlint の検査はルートの `oxlint.config.ts` の `no-restricted-imports` に置く。  
entry を追加するときの注意は [共有設定とチェックの規約](../conventions/checks.md#shared-configuration) にある。

- packages/content-model の ADR: [@fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする](../../packages/content-model/adr/astro-independence.md)

各規約は次のとおり。

- 規約 1: `apps/web/src/` で `astro:content` を import するのは、`content.config.ts` と `infrastructure/` だけにする。
  - `pages/`、`layouts/`、`features/` は、コンテンツを `apps/web/src/infrastructure/articles.ts` が export する関数を通して参照する。Oxlint が検査する。
  - `domain/` と `shared/` は必要な値を引数で受け取る。
- 規約 2: `@fukuemon/content-model` は Astro に依存しない。
  - `astro` と `astro:content` を依存に入れず、取得済みエントリを引数で受け取る。依存宣言と knip が検査する。
- 規約 3: island（`apps/web/src/{features,shared}/**/*.{tsx,jsx}`）は `astro`、`astro:content`、`.astro` を参照しない。
  - 必要な値は props で受け取る。Oxlint が `paths` と `patterns` で禁止する。
- 規約 4: `packages/` は `apps/` を参照しない。Oxlint が検査する。
- 規約 5: `apps/web/src/` の層をまたぐ参照を 1 方向にする。
  - 層と参照してよい向きは [層と置き場](../conventions/code-layers.md#layers) にあり、`fvsa/layer-dependencies` が検査する。  
    `features/` は `infrastructure/`・`domain/`・`shared/` を、`infrastructure/` は `domain/`・`shared/` を、`domain/` は `shared/lib/` を、`shared/` は `shared/` だけを参照してよい。
  - 組み立ての場所の `pages/` は `layouts/`・`features/`・`infrastructure/`・`domain/`・`shared/` を参照してよい。  
    `layouts/` は `features/`・`infrastructure/`・`domain/`・`shared/` を参照してよい。
  - `no-restricted-imports` でも、`features/`・`infrastructure/`・`domain/`・`shared/` から `pages/`・`layouts/` への参照を止める。  
    `infrastructure/`・`domain/`・`shared/` から `features/` への参照も止める。
  - `shared/` と `domain/` が機能のものを使うときは引数で受け取る。パスを文字列で持つと、ディレクトリ移動時に typecheck も lint も追従しない。
  - feature どうしの参照はエイリアス（`~/features/`）と相対パスの両方を止める。`oxlint.config.ts` は `features/` 配下を動的に読んで override を作り、`apps/web/src/` がなければ読み込みを失敗させる。
  - 複数の feature で必要なものは、種類の合う層へ移す。`infrastructure/` と `domain/` に置くかは、機能の数ではなくコードの種類で決まり、基準は [層と置き場の Promotion](../conventions/code-layers.md#promotion) にある。

tsconfig の `extends` 用 devDependencies である `@fukuemon/config` を除き、package ごとに許可する依存先は次のとおり。

- `@fukuemon/config`、`@fukuemon/ui`、`@fukuemon/playground-project`、`infra/` は workspace の他 package に依存しない。
- `@fukuemon/e2e` は workspace の他 package に依存しない。アプリの E2E が共有する字幕関数、E2E の lint 規則、Playwright の設定関数を持つ。
- `apps/docs-site` は workspace の他 package に依存しない。ビルドは `docs/` と、`docs/design/`・`docs/adr/` のシンボリックリンクが指す文書だけを読む。
- `@fukuemon/content-model` は `zod` だけに依存する。
- `apps/web` は `@fukuemon/ui`、`@fukuemon/content-model`、`@fukuemon/playground-project` に依存し、開発依存で `@fukuemon/e2e` を持つ。
  - tsconfig は `@fukuemon/config` の `base.json` と `astro/tsconfigs/strict` を `extends` し、`e2e/` は外して `e2e/tsconfig.json` で検査する。
- `apps/web/e2e/` は `apps/web` のコードを import せず、ビルド済みの `apps/web/dist/` を配信して開く（Oxlint で禁止）。実行方法は [E2E のテスト](../testing/e2e.md#running-tests) にある。
  - 例外として、`screens/screen-map.ts` は `apps/playground/e2e/screens/captured-states.ts` と `unrendered-elements.ts` を読む。
  - 対応表を出すコマンド（`agent-harness.json` の `screens.map_command`）は 1 つで、プレイグラウンドの画面の組み立てにも同じ一覧を使う。一覧を 2 か所に持つと、片方だけが古くなる。
- `apps/playground` は `@fukuemon/ui`、`@fukuemon/playground-project`、`@fukuemon/runtime-bridge` に依存する。  
  実行環境は `@fukuemon/node-runtime` と `@fukuemon/sql-runtime` の 2 つに依存し、`@fukuemon/go-runtime` には依存しない。  
  `apps/web`、`@fukuemon/content-model`、`unkernel` には直接依存しない。
  - `apps/playground/src/` 内の import の向きは [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#ディレクトリ) にある。

## packages/ui と実行環境の所有境界

- `packages/ui` のコンポーネントは Base（`src/base/`）と Case（`src/case/`）だけを持つ。コンポーネントのほか、トークン（`src/tokens/`）、挿絵（`src/art/`）、署名の SVG（`src/sign/`）、非 React の関数（`src/platform/`）などを置く。
  - Domain のコンポーネントは `packages/ui` に置かず、`apps/web/src/features/<機能>/` または `apps/playground/src/` の関心ごとのディレクトリに置く。
  - ブラウザ判定と設定の非 React 関数は `src/platform/` に、署名の SVG と変換関数は `src/sign/` に置き、サブパス export で提供する。ページ読み込み初期のスクリプトや Astro のページが、React コンポーネントを読まずに呼べるようにするため。
  - カタログの Worker 設定とヘッダは `apps/docs-site/` が持つ。
- `@fukuemon/node-runtime`、`@fukuemon/sql-runtime`、`@fukuemon/go-runtime` は、workspace の他 package にも React にも依存しない。
  - `@fukuemon/runtime-bridge` は `@fukuemon/node-runtime` と `@fukuemon/sql-runtime` だけに依存し、React には依存しない。
- `node-runtime`: `unkernel` に依存するのは `@fukuemon/node-runtime` だけにする。
  - 製品のコードで `unkernel` とそのサブパスを直接 import するのは、`packages/node-runtime/src/unkernel/` の `index.ts` と `kernel.ts` に限る。テストと `src/test/` のテスト用の偽物を除き、`packages/node-runtime/src/` のほかのファイルからの直接 import は Oxlint が禁止する。
  - `guest/` はブラウザ側のコードから切り離す。テストを含め、`guest/` は `node-runtime/` の直下、`unkernel/`、`unkernel` を読み込まない。
  - 読み込まない決まりは `require()` にも当てはまる。`guest/` の製品のファイルは `.cjs` で、モジュールの読み込みに `require()` を使う。
  - Oxlint が禁止するのは `import` 文、再 export、文字列を渡す `import()` に限り、`require()` の呼び出しは検査しない。
- Go 単一 WASM: `@fukuemon/go-runtime` は訪問者の Go コードを動かす単一の WASM ビルドを `packages/go-runtime/go/` に閉じる。
  - Cloudflare Workers の 1 ファイル上限（25 MiB）のため配信時は 2 ファイルに分けて結合コンパイルする。`wasm_exec.js` は `mise.toml` の Go と一致させる。
  - `packages/*` と `packages/go-runtime/go/` は、`fvsa` の層（[層と置き場](../conventions/code-layers.md#roots)）の対象にしない。Go の単一 WASM は `package main` であり、層の検査を当てない。
- SQL / PGlite: `@fukuemon/sql-runtime` はページの Web Worker に PGlite を 1 つだけ動かす。
  - SQL ペインと Go 実行環境は `SqlDatabase` 経由で直接共有し、Node 実行環境は `@fukuemon/runtime-bridge` の Unix ドメインソケット経由で共有する。
  - WebKit の COEP 要件のため、Worker 出力はチャンク分割せず単一ファイル（`pglite-worker-<hash>.js`）にする。
  - ADR: [ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する](../../docs/adr/shared-pglite.md)

## State Ownership

- 訪問者のデータをサーバーに保存しない。
  - ADR: [読者の identity を前提とする機能を作らず、バックエンドを持たない](../../docs/adr/no-reader-identity.md)
  - ADR: [基盤の設定を Terraform が、アプリの deploy と runtime の設定を Wrangler が管理し、1 つのリソースを両方から管理しない](../../docs/adr/terraform-wrangler-boundary.md)
- `apps/web`、`apps/playground`、`apps/docs-site` の Worker は `main` を持たず、ビルド済みの静的アセットだけを配信する。
- `apps/runtime-images` と `apps/preview` の Worker は `src/index.ts` の処理を持つが、訪問者のデータは保存しない。
  - `apps/runtime-images` は、R2 バケット（`IMAGES`）に置いた unkernel のイメージと関連ファイルを、許可する形のパスに対して返す。  
    `Range` や `ALLOWED_ORIGIN` に応じた CORS ヘッダも処理する。
    - ADR: [シェルのペインを、入れ済みの Alpine のイメージで unkernel で動かし、外への HTTP を許したホストだけを取りに行く Worker で通す](../../docs/adr/shell-pane-with-unkernel.md)
  - `apps/preview` は中継ページ（`/__relay/<port>`）と `ASSETS` のスクリプトを返す。Service Worker のスコープの外へ出たリクエストは、ポートを特定できるときだけ `/__uk/<port>/` の下へ戻し、特定できないときは 404 を返す。
    - packages/node-runtime の ADR: [unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける](../../packages/node-runtime/adr/preview-on-sibling-origin.md)
- クライアント側の状態は訪問者のブラウザにだけ置く。プレイグラウンドのファイルは IndexedDB に保存する（形は [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#保存) にある）。
- サイトの表示設定は `localStorage` の `fd-motion`、`fd-garden`、`fd-season`、`fd-time` に記録する（仕様は [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md#表示の設定) にある）。
  - 読むのは全ページの `head` の inline script で、`html` の `data-motion`、`data-garden`、`data-season-setting`、`data-time-setting` に反映する。画面とトップの場面は `html` の属性を読む。
  - 書くのは `apps/web/src/features/site-settings/SiteSettingsPopover.astro` だけにする。型と読み書き関数は `apps/web/src/shared/site-settings/settings.ts` に置く。例外は事前状態を作る E2E（`apps/web/e2e/tests/widgets/actions/`）だけ。
- ライトとダークから選んだ値は `localStorage` の `fd-theme` に記録する。
  - ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../docs/adr/theme-passed-by-url.md)
  - `packages/ui/src/platform/color-theme.ts` が読み書きする。  
    例外は事前状態を作る E2E（`apps/web/e2e/tests/widgets/actions/`）だけ。
- トップ（`/`）の初回訪問判定は `localStorage` の `fd-top-seen` に記録し、`head` の inline script だけが読み書きする。場面は `html` の class `intro` を読む。
  - 例外は `scripts/measure-top-lighthouse.mjs` と `apps/web/e2e/tests/widgets/actions/` だけ。キーの意味と書く属性は `apps/web/src/features/garden-stage/`（`visit.adapter.ts`、`stage.adapter.ts`）にある。
- 訪問済みの表示は CSS の `:visited` に任せ、一覧の分類の絞り込みは URL パラメータで表す（[設計不変量 8](../../docs/design/DesignDoc.md#設計不変量)）。
