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
独立したパッケージにするのは、各パッケージが `devDependencies` に入れて、設定を `extends` できるようにするためである。  
新しい package は、設定を複製せずにこの tsconfig を参照する（[context/tech-stack.md の Scaffolding](../../context/tech-stack.md#scaffolding)）。  
全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。

## Scope

持つもの。

- 型のチェックの強さと、モジュールの解決の方法を決める tsconfig（`tsconfig/base.json`）

持たないもの。

- Oxlint の設定。ルートの `oxlint.config.ts` が持つ。
- vitest の設定。各 package が持つ。
- package ごとの `include`、`lib`、`types`。各 package の `tsconfig.json` が持つ。

## Structure and Flow

次の図は、tsconfig を `extends` する側と、しない側を示す。

```mermaid
flowchart LR
    base["packages/config/<br/>tsconfig/base.json"]
    pkgs["packages/ の package（ui を除く）と<br/>apps/playground"]
    e2e["apps/web/e2e"]
    web["apps/web"]
    astro["astro/tsconfigs/strict"]
    ui["packages/ui<br/>自分の tsconfig だけで書く"]
    pkgs -->|"extends"| base
    e2e -->|"extends"| base
    web -->|"extends"| astro
```

## Constraints

- 依存の向きは [context/codebase.md の Dependency Rules](../../context/codebase.md#dependency-rules) にある。
- `packages/e2e` と `apps/web/e2e` が `noUncheckedIndexedAccess` を外す理由は、[context/conventions.md の Check Exclusions](../../context/conventions.md#check-exclusions) にある。

## Open Questions

### 未解決の論点

- `packages/ui` を、この tsconfig の `extends` にそろえる: [#369](https://github.com/Fukuemon/fukuemon.dev/issues/369)
