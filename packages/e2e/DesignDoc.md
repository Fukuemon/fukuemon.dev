---
type: feature-design
title: E2E の共有の層（packages/e2e）
description: アプリの E2E が共有する Playwright の設定、字幕、E2E の lint の規則、画面仕様の撮影のヘルパーを持つパッケージの目的、範囲、使う側との関係、制約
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
ルートの ADR: [E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く](../../docs/adr/e2e-per-app.md)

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
        screens["screens/<br/>captureScreenSnapshot、captureStory"]
    end
    subgraph web ["apps/web/e2e"]
        pw["playwright.config.ts と<br/>playwright.capture.config.ts"]
        specs["tests/specs/"]
        oxlint["oxlint.e2e.json"]
        capture["screens/<br/>画面仕様の撮影の spec"]
    end
    pw -->|"配信のポート、録画の設定"| config
    specs -->|"字幕の表示"| caption
    oxlint -->|"jsPlugins"| lint
    capture -->|"PNG と座標の書き出し"| screens
```

## Constraints

- 依存の向きは [context/codebase.md の Dependency Rules](../../context/codebase.md#dependency-rules) にある。
- 字幕の関数と lint の規則は、スキル playwright-capture と setup-e2e-lint の写しである。
  - `caption.ts` は、カタログの `packages/ui/e2e/fixtures/caption.ts` と同じ写しで、直したときは両方を直す。
- `screens/` は、スキル write-screen-spec の `assets/adapters/playwright/` の写しを元に、ローカル独自の動作と未取り込みの差分を持つ。
  - ローカル独自の動作は次のとおり。
    - 画面の種別がダイアログのとき、ダイアログの根の要素に付いた要素 ID を、`:scope` のセレクターで根の要素自身とも照らす。
    - 要素の矩形を撮る画像の範囲に切り詰め、画像の外の要素と、幅か高さが 1px 以下の要素を見えない要素として扱う。
    - 祖先を含めた不透明度が 0 の要素を見えない要素として扱う。
  - `screens-v0.5.0` から未取り込みの差分と現在の制約は次のとおり。
    - `parseElementsFromScreenMarkdown` は見出し名ではなく先頭 3 列固定（名前・種別・要素 ID）で読む。番号列付きの 5 列形式（`number`・`parent` 列）と親要素内でのロール・文言検索には対応しない。
    - 画面の種別は `screen` と `dialog` だけを受け入れ、`kind: layout` には対応しない。
    - 番号付き画像（`marked`）と `findAbsentElements` は未取り込み。
    - 番号列と `kind: layout` の採用判断までは、撮影対象の画面仕様書を従来の 3 列形式（`screen`・`dialog`）に限る。
  - 単体テストは `pnpm --filter @fukuemon/e2e test` で流し、ルートの `pnpm run test` にも含まれる。
- lint の規則に渡す値と、Oxlint の設定のファイルの名前の制約は、[E2E のテスト](../../context/testing/e2e.md#lint-rule-options) にある。

## Open Questions

なし
