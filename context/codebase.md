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
verified_commit: f4d17538
---

# コードベースの構造

全体の構成とモジュールの責務は [docs/design/DesignDoc.md](../docs/design/DesignDoc.md#architecture) にある。  
詳細と個別の規約は、次の下位文書に分ける。

- [コードベースの境界と依存規約](codebase/boundaries.md): 依存規約 1〜5、`packages/*` の依存方向、`packages/ui` の分類、実行環境パッケージの所有境界、状態の所有
- [配置規則と URL 規約](codebase/placement.md): `apps/web` のディレクトリ分割と islands の規約、`packages` 切り出し基準、`apps/playground` と `infra` の配置、URL 規約
- [層と置き場](conventions/code-layers.md): `apps/web/src` と `apps/playground/src` の `fvsa` の層、組み立ての場所、参照してよい向き、`fvsa-rule.mjs` に渡す値と規則を外す置き場

## Module Boundaries

`apps/`（1 Worker 1 アプリ）、workspace 外の `infra/`、ルート配置の `zensical.toml` と Python 依存は [コードベースの境界と依存規約](codebase/boundaries.md#module-boundaries) にある。  
共有設定、`packages/ui` のコンポーネント分類、実行環境パッケージの所有境界も [コードベースの境界と依存規約](codebase/boundaries.md) にまとめる。

## Dependency Rules

依存規約は 5 つあり、描画レイヤの差し替えとデータソースの移行を成り立たせる。  
規約 1・3・4・5 はルートの `oxlint.config.ts` の `no-restricted-imports` で、規約 2 は package の依存宣言と knip で機械検査する。  
2 つのアプリの層と依存の向きは、ルートの `oxlint.config.ts` で読み込む `fvsa-rule.mjs` でも検査する。  
層と向きは [層と置き場](conventions/code-layers.md) にある。

- 各規約の内容と package ごとの許可する依存先は [コードベースの境界と依存規約](codebase/boundaries.md#dependency-rules) にある。
- island の framework 方針と `.astro` の islands 規約は [配置規則と URL 規約](codebase/placement.md#astro-の-islands-規約) にある。

## State Ownership

どの Worker も訪問者のデータをサーバーに保存しない。  
`apps/web`・`apps/playground`・`apps/docs-site` はビルド済みの静的アセットだけを配信し、`apps/runtime-images`・`apps/preview` は `src/index.ts` の処理を持つ。  
各 Worker の詳細、クライアント側の状態（`localStorage`・IndexedDB）、URL パラメータの所有元は [コードベースの境界と依存規約](codebase/boundaries.md#state-ownership) にある。

## Placement Rules

`apps/web/src/` と `apps/playground/src/` の `fvsa` の層と組み立ての場所は [層と置き場](conventions/code-layers.md#layers) にある。  
`apps/web/src/` のディレクトリは共有の度合いで分けず、そのディレクトリが答える問いで分ける。  
`features/` 内は関心ごとのディレクトリで分け、実装種別のディレクトリと re-export 用の `index.ts` を作らない。

`apps/web` のディレクトリ分割と `.astro` の islands 規約、`packages` 切り出し基準、`apps/playground`、`infra`、URL 規約は [配置規則と URL 規約](codebase/placement.md) にある。
