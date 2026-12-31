---
type: context
title: 技術スタック
description: 採用ツールの役割とバージョンの所在、不採用ツール、バージョン更新時の確認、新しい package の作り始め
status: stable
governs:
  - package.json
  - pnpm-workspace.yaml
  - mise.toml
  - apps/web/package.json
  - apps/playground/package.json
  - packages/ui/package.json
  - .github/workflows/
verified_commit: d1ef8411
---

# 技術スタック

バージョンそのものと選定理由は書かない。  
Vite+ の詳細な取り決めは [Vite+ の取り決め](tech-stack/vite-plus.md) にある。

## Toolchain

npm パッケージのバージョンは各 package の `package.json`（`vite` と `vite-plus` は `pnpm-workspace.yaml` の `catalog`）にある。  
Node.js・Go・uv・apm・similarity-ts のバージョンは `mise.toml` にある。  
Yaegi のバージョンは `packages/go-runtime/go/go.mod` に、pnpm のバージョンはルート `package.json` の `packageManager` にある。

- ADR: [ツールのバージョンを mise で固定する](../docs/adr/pin-tools-with-mise.md)

ツールごとの役割と使い方の取り決めは次のとおり。

- Astro は全画面を描画する framework として使う。Starlight は使わない。
  - apps/web の ADR: [Starlight を使わず、Astro だけで画面を組み、コードの見た目に Expressive Code を使う](../apps/web/adr/astro-without-starlight.md)
- React は `packages/ui` のコンポーネントと `apps/web` の island に使い、`@astrojs/react` は `packages/ui` を `client:*` なしで描画するのにも使う。
- `apps/playground` は Vite の React アプリで、React Compiler（`babel-plugin-react-compiler`）を `apps/playground` のビルドにだけ入れる。
  - apps/playground の ADR: [プレイグラウンドを Vite の React のアプリにする](../apps/playground/adr/vite-react-app.md)
  - apps/playground の ADR: [React Compiler を apps/playground にだけ入れる](../apps/playground/adr/react-compiler.md)
- `unkernel` は `@fukuemon/node-runtime` だけで使い、import 先は [Node の実行環境の Design Doc](../packages/node-runtime/DesignDoc.md#unkernel-の実装) に閉じる。
- `apps/web`、`apps/playground`、`packages/ui`（Storybook を含む）は CSS Modules で書き、Tailwind CSS は使わない。トークンは DTCG の JSON から Style Dictionary で CSS を生成し、stylelint が `*.module.css` の原則を検査する（[packages/ui/DesignDoc.md](../packages/ui/DesignDoc.md#トークンの層)）。
  - ADR: [スタイルを CSS Modules で書き、design-system の stylelint と check-raw-values で原則を検査する](../docs/adr/css-modules-and-stylelint.md)
- Storybook は `packages/ui` のカタログに使い、a11y・docs・vitest・themes アドオンと `storybook-addon-pseudo-states` を入れる。story は Vitest のブラウザモード（Playwright Chromium）でテストする。
  - packages/ui の ADR: [packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする](../packages/ui/adr/components-and-catalog.md)
- `@electric-sql/pglite` は `@fukuemon/sql-runtime` がページの Web Worker で動かす。
- Go と Yaegi は `@fukuemon/go-runtime` の WASM ビルドに使い、`wasm_exec.js` は `mise.toml` の Go と一致させる。
  - packages/go-runtime の ADR: [Go のコードを、Go のコンパイラとリンカの WASM でブラウザの中でビルドする](../packages/go-runtime/adr/go-compiler-wasm.md)
- `@fukuemon/runtime-bridge` のゲスト向けバンドルには rolldown を使う。
- CodeMirror 6 はプレイグラウンドのエディタ（色は `packages/ui` のセマンティックトークン）に、xterm.js はターミナル表示に使う。
- Zensical は `apps/docs-site` のドキュメントサイトビルドに使い、Python と依存は uv が用意する。
  - apps/docs-site の ADR: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](../apps/docs-site/adr/zensical-with-catalog.md)
- Expressive Code（`astro-expressive-code`）はコードブロック描画に、Pele は mermaid 図のビルド時 SVG 変換（[apps/web の mermaid-with-pele](../apps/web/adr/mermaid-with-pele.md)）に使う。
  - subset-font は見出し書体のサブセット生成、satori と `@resvg/resvg-js` は画像生成、three はトップの立体の庭の場面バンドルにだけ使う。
- pnpm は workspace の package manager として使う。Vite+ の利用範囲とキャッシュ規約は [Vite+ の取り決め](tech-stack/vite-plus.md) にある。
- Oxlint は `--type-aware`（tsgo は `oxlint-tsgolint` 経由）で lint に使う。`jsPlugins` で `lint/oxlint-plugin.mjs` と `lint/design-system-rule.mjs` を読む。Oxfmt は format に使う。
  - 組み込みの `plugins` を書くときはデフォルト 4 種（`eslint`・`typescript`・`unicorn`・`oxc`）も並べる。
  - `react-doctor` は差分だけを見るため、全ファイルに掛ける React の規則は Oxlint が持つ。
- 型チェックは `apps/web` が `astro check`、そのほかは `tsc` を使う。未使用検出に knip、unit test に Vitest、ブラウザテストと計測に Playwright を使う。
- textlint は文章チェック、commitlint はコミットメッセージ形式チェック、react-doctor・similarity-ts・Lefthook は品質チェックに使う（実行点は [共有設定とチェックの規約](conventions/checks.md#shared-configuration) にある）。
- Terraform と `cloudflare/cloudflare` provider は基盤管理に使う。  
  Wrangler は `apps/web`・`apps/playground`・`apps/docs-site`・`apps/runtime-images`・`apps/preview` の deploy に使う。

パッケージマネージャーが管理しないツールのバージョン管理は次のとおり。

- Terraform の CLI は `.github/workflows/check.yml` と `apply.yml` の `terraform_version` に固定する。provider は `infra/*/.terraform.lock.hcl` に固定する。
- react-doctor は依存に入れず、`check:doctor` の `npx` でバージョンを固定する。Lighthouse はルート `package.json` の `devDependencies` に固定する。
- similarity-ts は mise の `github` backend でインストールする。

Bun と Biome は使わない。  
ツールを追加するときは同梱ツールとの重複を避け、バージョン管理手段を 1 つにし、beta ツールには撤退手段を残す。

- ADR: [品質のチェックに react-doctor、knip、similarity-ts を採り、Bun と Biome を採らない](../docs/adr/quality-tools.md)

## Upgrade Checks

- `vite-plus`・Astro・`apps/web/vite.config.ts` を変えるときは、[Vite+ の取り決め](tech-stack/vite-plus.md#vitest-のバージョン管理と更新時の確認) のキャッシュ 4 点を確認する。
  - `vite-plus` 更新時は `packages/ui/package.json` の `vitest` も同梱バージョンに合わせる。
- `mise.toml` の Go のバージョンを上げるときは `$(go env GOROOT)/lib/wasm/wasm_exec.js` を `packages/go-runtime/src/worker/vendor/` へコピーする。
  - その後 `@fukuemon/go-runtime` のビルドが通ることを確認する。
- 上の 2 項目以外のパッケージとツールを更新するときは、`pnpm run check` と `pnpm run test:e2e` が通ることを確認する。
  - 変更する領域に既存の点検コマンドがあれば、それも実行する。
    - Terraform と provider なら `pnpm run infra:check` を実行する。
  - 点検コマンドの一覧は [共有設定とチェックの規約](conventions/checks.md) にある。

## Scaffolding

- 新しい package を作るときは `packages/config` の共有設定を参照し、設定を複製しない（置き場は [共有設定とチェックの規約](conventions/checks.md#shared-configuration) にある）。
- shadcn/ui は使わない。対話コンポーネント（`Dialog`、`ActionMenu` など）は `packages/ui` の Base に React と clsx で書く（使わないライブラリ一覧は [packages/ui/DesignDoc.md](../packages/ui/DesignDoc.md#コンポーネントの分類と置き場) にある）。
- 新しい package を切り出す条件は [配置規則と URL 規約](codebase/placement.md#packages) にある。
