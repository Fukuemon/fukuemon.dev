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

次の図は、tsconfig の `extends` の関係を示す。

```mermaid
flowchart LR
    base["packages/config/<br/>tsconfig/base.json"]
    pkgs["packages/ の package と<br/>apps/playground と apps/runtime-images"]
    uie2e["packages/ui/e2e"]
    ui["packages/ui/tsconfig.json"]
    e2e["apps/web/e2e と<br/>apps/docs-site/e2e"]
    web["apps/web"]
    astro["astro/tsconfigs/strict"]
    pkgs -->|"extends"| base
    e2e -->|"extends"| base
    uie2e -->|"extends"| ui
    ui -->|"extends"| base
    web -->|"extends"| base
    web -->|"extends"| astro
```

## Constraints

- 依存の向きは [context/codebase.md の Dependency Rules](../../context/codebase.md#dependency-rules) にある。
- 共有の厳格フラグを外す対象と理由は、[context/conventions/checks.md の Check Exclusions](../../context/conventions/checks.md#check-exclusions) にある。

## Open Questions

なし
