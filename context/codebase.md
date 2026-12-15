---
type: context
title: コードベースの構造
description: package とディレクトリの境界、依存規約 1〜5、状態の所有、配置規則と URL 規約の要約と下位文書へのポインタ
status: stable
governs:
  - pnpm-workspace.yaml
  - apps/web/src/
  - apps/playground/src/
  - packages/
  - oxlint.config.ts
verified_commit: 35949378
---

# コードベースの構造

全体の構成とモジュールの責務は [docs/design/DesignDoc.md](../docs/design/DesignDoc.md#components) にある。  
詳細と個別の規約は、次の下位文書に分ける。

- [コードベースの境界と依存規約](codebase/boundaries.md): 依存規約 1〜5、`packages/*` の依存方向、`packages/ui` の分類、実行環境パッケージの所有境界、状態の所有
- [配置規則と URL 規約](codebase/placement.md): `apps/web` のディレクトリ分割と islands の規約、`packages` 切り出し基準、`apps/playground` と `infra` の配置、URL 規約

## Module Boundaries

- `apps/` には 1 つの Worker に deploy するアプリ（`apps/web`、`apps/playground`、`apps/docs-site`）を 1 つずつ置く。
  - ADR-0013: [訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる](../docs/adr/0013-subdomains-and-workers.md)
- `infra/` はどこからも import されないため、workspace の package にしない。
- ドキュメントサイトの `zensical.toml` と Python の依存（`pyproject.toml`、`uv.lock`）は、Zensical が設定ファイル外の `docs/` を読まない制約に合わせてルートに置く。
- 共有設定の置き場、`packages/ui` のコンポーネント分類、実行環境パッケージの所有境界は [コードベースの境界と依存規約](codebase/boundaries.md) にある。

## Dependency Rules

依存規約は 5 つあり、描画レイヤの差し替えとデータソースの移行を成り立たせる。  
規約 1・3・4・5 はルートの `oxlint.config.ts` の `no-restricted-imports` で、規約 2 は package の依存宣言と knip で機械検査する。

- 各規約の内容、package ごとの許可する依存先、island の framework 方針は [コードベースの境界と依存規約](codebase/boundaries.md#dependency-rules) にある。

## State Ownership

実行時のサーバー処理とサーバー側の永続状態を持たず、すべてをビルド時に解決する。  
クライアント側の状態（`localStorage`・IndexedDB）と URL パラメータの所有元は [コードベースの境界と依存規約](codebase/boundaries.md#state-ownership) にある。

## Placement Rules

`apps/web/src/` のディレクトリは共有の度合いで分けず、そのディレクトリが答える問いで分ける。  
`features/` 内は関心ごとのディレクトリで分け、実装種別のディレクトリと re-export 用の `index.ts` を作らない。

- `apps/web` のディレクトリ分割と `.astro` の islands 規約、`packages` 切り出し基準、`apps/playground`、`infra`、URL 規約は [配置規則と URL 規約](codebase/placement.md) にある。
