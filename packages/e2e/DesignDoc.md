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

`@fukuemon/e2e` は、どのアプリの E2E でも使うものだけを持つ。  
E2E テストは、開くアプリの `apps/<アプリ>/e2e` に置く。  
共有するものをここに残すのは、プレイグラウンドの E2E を追加するときに、字幕関数と lint 規則を移動せずに済むため。

- ルートの ADR: [E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く](../../docs/adr/e2e-per-app.md)

全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。

## Scope

持つもの。

- アプリを配信するポートを決める関数と、エビデンス撮影用の設定を生成する関数（`config.ts`）
- spec 用の字幕関数（`tests/fixtures/caption.ts`）
- E2E テストのコードの書き方を止める lint 規則と、それをラップする Oxlint プラグイン（`lint/`）
- 画面仕様のスナップショット（PNG と座標の `.bounds.json`）を Playwright の Page から撮影するヘルパー（`screens/`）
- 画面仕様書の構成要素の対応表を組み立てる関数（`screens/element-map.ts`）。HTML、ファイル、Playwright に依存しない。
  - `mergeElementLists`: 複数のページまたは状態の並びを 1 つにまとめる。
  - `flattenNesting`: 入れ子を 2 階層にそろえる。
  - `insertUnbuiltElements`: ビルドした HTML に出力されない要素を、表の位置に挿入する。
  - `findInconsistencies`: 同じ名前の要素で、場所によって異なる種別、要素 ID、親を収集する。
  - `readMarkedElement`、`scopeElement`、`duplicatedErrors`、`isMarked`: 目印を持つ要素を構成要素に変換し、記述の誤りを収集する。
- 撮影時に開いた画面の目印を読み取って画面仕様書の表と照合する関数と、撮影対象の画面一覧を画面仕様書と比較する関数（`screens/captured-elements.ts`、`checkScreenList`）

持たないもの。

- E2E テスト。`apps/web/e2e/`、`apps/playground/e2e/`、`packages/ui/e2e/` が持つ。
- アプリごとの Playwright 設定と、lint 規則に渡す値。各アプリの E2E が持つ。

## Structure and Flow

次の図は、各アプリの E2E がこのパッケージのどのモジュールを参照するかと、`apps/web/e2e` の対応表が `apps/playground/e2e` の一覧を参照する関係を示す。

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
- 字幕関数と lint 規則は、スキル playwright-capture と setup-e2e-lint からのコピー。
  - `caption.ts` はカタログの `packages/ui/e2e/fixtures/caption.ts` と同じコピーであり、修正するときは両方を修正する。
- `screens/` はスキル write-screen-spec の `assets/adapters/playwright/` のコピーを基にしており、ローカル独自の動作と配布元との違いを持つ。
  - ローカル独自の動作は次のとおり。`captureScreenSnapshot` と `findAbsentElements` は同じ判定を使う。
    - 画面の種別がダイアログのとき、ダイアログのルート要素に付いた要素 ID を、`:scope` セレクターでルート要素自身とも照合する。
    - 要素の矩形を撮影画像の範囲に切り詰め、画像外の要素と、幅か高さが 1px 以下の要素を見えない要素として扱う。
    - 祖先を含めた不透明度が 0 の要素を見えない要素として扱う。
  - 配布元との違いは次のとおり。
    - `findAbsentElements` は画像の範囲に切り詰めるため、撮影画像の寸法を第 4 引数に取る。その結果、ロールと文言で検索しない指定（`matchByRole: false`）は第 5 引数になる。
    - 番号付きの撮影と番号マーカーの削除の両方が失敗したとき、このリポジトリの `captureScreenSnapshot` はマーカー削除のエラーを投げ、配布元は撮影のエラーを投げる。
    - `readScreenHarness`（`screen-harness.ts`）は、`agent-harness.json` の撮影設定を読み込む、このリポジトリ固有の関数。
    - 配布元が `export` するもののうち、このパッケージのコードもテストも使わないものには `export` を付けない。ただし、公開する関数の引数か戻り値の型からたどれる型は、使う側が無くても `export` を付ける。
    - ファイルの拡張子は `.ts` とし、整形はこのリポジトリの Oxfmt に従う。
  - 単体テストは `pnpm --filter @fukuemon/e2e test` で実行し、ルートの `pnpm run test` にも含まれる。
- lint 規則に渡す値と Oxlint 設定ファイル名の制約は [E2E のテスト](../../context/testing/e2e.md#lint-rule-options) にある。

## Open Questions

なし
