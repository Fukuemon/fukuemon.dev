---
type: feature-design
title: E2E の共有の層（packages/e2e）
description: アプリの E2E が共有する Playwright の設定の関数、字幕の関数、E2E の lint の規則を持つパッケージの目的、範囲、使う側との関係、制約
status: stable
governs:
  - packages/e2e/
verified_commit: unverified
---

# E2E の共有の層（packages/e2e）

## Purpose

`@fukuemon/e2e` は、どのアプリの E2E も使うものだけを持つ。  
E2E のテストは、開くアプリの `apps/<アプリ>/e2e` に置く。  
共有するものをここに残すのは、プレイグラウンドの E2E を足すときに、字幕の関数と lint の規則を動かさずに済むためである。  
ルートの ADR-0003: [E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く](../../docs/adr/0003-e2e-per-app.md)

全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。

## Scope

持つもの。

- アプリを配信するポートを決める関数と、エビデンスを撮る config を作る関数（`config.ts`）
- spec の字幕の関数（`tests/fixtures/caption.ts`）
- E2E のテストのコードの書き方を止める lint の規則と、それを包む Oxlint の plugin（`lint/`）
- 画面仕様のスナップショット（PNG と座標の `.bounds.json`）を Playwright の Page から撮るヘルパー（`screens/`）

持たないもの。

- E2E のテスト。`apps/web/e2e/` と `packages/ui/e2e/` が持つ。
- アプリごとの Playwright の config と、lint の規則に渡す値。アプリの E2E が持つ。

## Structure and Flow

次の図は、アプリの E2E がこのパッケージのどれを読むかを示す。

```mermaid
flowchart LR
    subgraph shared ["packages/e2e"]
        config["config.ts<br/>previewPort、captureConfig"]
        caption["tests/fixtures/caption.ts<br/>字幕"]
        lint["lint/<br/>規則と Oxlint の plugin"]
    end
    subgraph web ["apps/web/e2e"]
        pw["playwright.config.ts と<br/>playwright.capture.config.ts"]
        specs["tests/specs/"]
        oxlint["oxlint.e2e.json"]
    end
    pw -->|"配信のポート、録画の設定"| config
    specs -->|"字幕の表示"| caption
    oxlint -->|"jsPlugins"| lint
```

## Constraints

- 依存の向きは [context/codebase.md の Dependency Rules](../../context/codebase.md#dependency-rules) にある。
- 字幕の関数と lint の規則は、スキル playwright-capture と setup-e2e-lint の写しである。
  - `caption.ts` は、カタログの `packages/ui/e2e/fixtures/caption.ts` と同じ写しで、直したときは両方を直す。
- `screens/` は、スキル write-screen-spec の `assets/adapters/playwright/` の写しである。
  - 写したときに、ダイアログの根の要素に付いた要素 ID を、根の要素自身と照らす処理を足した。
  - 写したときに、要素の矩形を撮る画像の範囲に切り詰め、画像の外の要素と幅か高さが 1px 以下の要素を見えない要素として扱う処理を足した。
- lint の規則に渡す値と、Oxlint の設定のファイルの名前の制約は、[E2E のテスト](../../context/testing/e2e.md#lint-rule-options) にある。

## Open Questions

なし
