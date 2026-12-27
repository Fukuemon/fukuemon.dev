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
- 画面仕様書の構成要素の対応表を組み立てる関数（`screens/element-map.ts`）。HTML、ファイル、Playwright に依存しない。
  - `mergeElementLists`: 複数のページか状態の並びを 1 つにまとめる。
  - `flattenNesting`: 入れ子を 2 段にそろえる。
  - `insertUnbuiltElements`: ビルドした HTML に出ない要素を、表の位置に差し込む。
  - `findInconsistencies`: 同じ名前の要素で、場所によって違う種別、要素 ID、親を集める。
  - `readMarkedElement`、`scopeElement`、`duplicatedErrors`、`isMarked`: 目印を持つ要素を構成要素にし、書き方の誤りを集める。
- 撮影で開いた画面の目印を読み取り、画面仕様書の表と照合する関数と、撮る画面の一覧を画面仕様書と比較する関数（`screens/captured-elements.ts`、`checkScreenList`）

持たないもの。

- E2E のテスト。`apps/web/e2e/` と `packages/ui/e2e/` が持つ。
- アプリごとの Playwright の config と、lint の規則に渡す値。アプリの E2E が持つ。

## Structure and Flow

次の図は、アプリの E2E がこのパッケージのどれを読むかと、`apps/web/e2e` の対応表が `apps/playground/e2e` の一覧を読む関係を示す。

```mermaid
flowchart LR
    subgraph shared ["packages/e2e"]
        config["config.ts<br/>previewPort、captureConfig"]
        caption["tests/fixtures/caption.ts<br/>字幕"]
        lint["lint/<br/>規則と Oxlint の plugin"]
        screens["screens/<br/>captureScreenSnapshot、captureStory"]
        elements["screens/element-map.ts<br/>対応表を組み立てる関数"]
        captured["screens/captured-elements.ts<br/>目印の読み取りと表との比較"]
    end
    subgraph web ["apps/web/e2e"]
        pw["playwright.config.ts と<br/>playwright.capture.config.ts"]
        specs["tests/specs/"]
        oxlint["oxlint.e2e.json"]
        capture["screens/<br/>画面仕様の撮影の spec"]
        map["screens/screen-map.ts<br/>構成要素の対応表"]
    end
    subgraph playground ["apps/playground/e2e"]
        shots["screens/<br/>画面仕様の撮影の spec"]
        check["screens/check-elements.mts<br/>表との比較"]
        lists["screens/captured-states.ts と<br/>unrendered-elements.ts"]
    end
    pw -->|"配信のポート、録画の設定"| config
    specs -->|"字幕の表示"| caption
    oxlint -->|"jsPlugins"| lint
    capture -->|"PNG と座標の書き出し"| screens
    map -->|"要素の並びと入れ子"| elements
    map -->|"撮影の結果からの組み立て"| captured
    map -->|"撮る画面と撮れない要素の一覧"| lists
    shots -->|"PNG と座標の書き出し"| screens
    shots -->|"目印の書き出し"| captured
    check -->|"表との比較"| captured
    captured -->|"要素の並びと入れ子"| elements
```

## Constraints

- 依存の向きは [context/codebase.md の Dependency Rules](../../context/codebase.md#dependency-rules) にある。
- 字幕の関数と lint の規則は、スキル playwright-capture と setup-e2e-lint の写しである。
  - `caption.ts` は、カタログの `packages/ui/e2e/fixtures/caption.ts` と同じ写しで、直したときは両方を直す。
- `screens/` は、スキル write-screen-spec の `assets/adapters/playwright/` の写しを元に、ローカル独自の動作と、配布元との形の違いを持つ。
  - ローカル独自の動作は次のとおり。
    `captureScreenSnapshot` と `findAbsentElements` は、同じ判定を使う。
    - 画面の種別がダイアログのとき、ダイアログの根の要素に付いた要素 ID を、`:scope` のセレクターで根の要素自身とも照らす。
    - 要素の矩形を撮る画像の範囲に切り詰め、画像の外の要素と、幅か高さが 1px 以下の要素を見えない要素として扱う。
    - 祖先を含めた不透明度が 0 の要素を見えない要素として扱う。
  - 配布元との形の違いは次のとおり。
    - `findAbsentElements` は画像の範囲に切り詰めるため、撮る画像の寸法を 4 番目の引数に取る。
      その結果、ロールと文言で探さない指定（`matchByRole: false`）は 5 番目の引数になる。
    - 番号付きの撮影と番号の印の削除の両方が失敗したとき、このリポジトリの `captureScreenSnapshot` は印の削除のエラーを投げ、配布元は撮影のエラーを投げる。
    - `readScreenHarness`（`screen-harness.ts`）は、`agent-harness.json` の撮影の設定を読む、このリポジトリだけの関数である。
    - 配布元が `export` するもののうち、このパッケージのコードもテストも使わないものは、`export` を付けない。
      ただし、公開する関数の引数か戻り値の型からたどれる型は、使う側が無くても `export` を付ける。
    - ファイルの拡張子は `.ts` で、整形はこのリポジトリの Oxfmt に従う。
  - 単体テストは `pnpm --filter @fukuemon/e2e test` で流し、ルートの `pnpm run test` にも含まれる。
- lint の規則に渡す値と、Oxlint の設定のファイルの名前の制約は、[E2E のテスト](../../context/testing/e2e.md#lint-rule-options) にある。

## Open Questions

なし
