---
type: feature-design
title: 共有の設定（packages/config）
description: workspace の package が extends する tsconfig を 1 か所に置くパッケージの目的、範囲、使う側との関係、制約
status: stable
governs:
  - packages/config/
verified_commit: unverified
---

# 共有の設定（packages/config）

## Purpose

`@fukuemon/config` は、workspace の package が共有する tsconfig を 1 か所に置く。  
package ごとに設定を複製すると、型のチェックの強さが package ごとにずれるためである。  
全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。

## Scope

持つもの。

- 型のチェックの強さと、モジュールの解決の方法を決める tsconfig（`tsconfig/base.json`）

持たないもの。

- Oxlint の設定。ルートの `oxlint.config.ts` が持つ。
- vitest の設定。各 package が持つ。
- package ごとの `include`、`lib`、`types`。各 package の `tsconfig.json` が持つ。

## Structure and Flow

次の図は、tsconfig を `extends` する側を示す。

```mermaid
flowchart LR
    base["packages/config/<br/>tsconfig/base.json"]
    pkgs["packages/ の package と<br/>apps/playground"]
    e2e["apps/web/e2e"]
    web["apps/web"]
    astro["astro/tsconfigs/strict"]
    pkgs -->|"extends"| base
    e2e -->|"extends"| base
    web -->|"extends"| astro
```

## Constraints

- このパッケージは、どこにも依存しない。tsconfig を `extends` するための `devDependencies` の `@fukuemon/config` は、どの package も持ってよい。
  - 依存の規約は [context/codebase.md](../../context/codebase.md#dependency-rules) にある。
- `apps/web` は、Astro の型を使うので、`astro/tsconfigs/strict` を `extends` する。サイトの E2E（`apps/web/e2e/`）は、この tsconfig から外し、`@fukuemon/config` を `extends` する。
- `packages/e2e` と `apps/web/e2e` の tsconfig は、`noUncheckedIndexedAccess` を外す。スキルの写しの字幕の関数が、添字で読んだ値をそのまま使うためである。

## Open Questions

なし
