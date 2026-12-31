---
type: context
title: テスト
description: テスト種別ごとの責務、環境条件別テストの副接尾辞と実行ランナー、カバレッジ方針、モックとテストデータの方針
status: stable
governs:
  - packages/content-model/
  - apps/playground/test/
  - packages/ui/vite.config.ts
  - apps/web/vitest.config.ts
  - apps/playground/vitest.config.ts
  - packages/sql-runtime/vitest.config.ts
  - packages/go-runtime/vitest.config.ts
  - packages/node-runtime/vitest.config.ts
  - packages/runtime-bridge/vitest.config.ts
  - packages/playground-project/vitest.config.ts
  - scripts/build-docs-source.test.mjs
verified_commit: 59bbee52
---

# テスト

トップの性能計測・実行環境条件・必須テスト基準・テストの書き方は [トップ性能計測・環境条件・必須テスト](testing/performance.md) に、E2E とエビデンスの詳細は次の下位文書に分ける。

- [トップ性能計測・環境条件・必須テスト](testing/performance.md): Lighthouse・イントロ計測、実行環境条件、`--since-last-run`、必須テスト、書き方
- [E2E のテスト](testing/e2e.md): Playwright・`agent-harness.json` 参照・testid・E2E lint・一般コマンド
- [トップの庭の E2E](testing/e2e-garden.md): 庭の testid、SwiftShader 実行特例、基準スナップショット再生成
- [エビデンス](testing/evidence.md): 撮影対象、保存先、撮影ツールと環境
- [pull request へのエビデンス添付](testing/evidence-pr.md): `gh --attach` を使ったスレッド・本文更新手順

## Test Types and Guarantees

テストの種類ごとに保証する範囲とツールは次のとおり。

| 種類           | 主な対象                                                                                                                                                              | ツール                        | 保証すること                                                                                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unit           | `packages/content-model`、`packages/playground-project`、`apps/web` の純粋モジュール、`_headers` 等                                                                   | Vitest                        | 関係グラフ・シリーズ・目次・schema・ヘッダ規則・rehype・記事公開判定・フォント処理の分岐を網羅する                                                                                                                |
| unit           | `packages/sql-runtime`・`packages/go-runtime`・`packages/node-runtime`・`packages/runtime-bridge`                                                                     | Vitest、`go test`             | 本物の PGlite や Unix ソケット、モック Worker と偽実装で各実行環境と中継の異常系を含む分岐を踏む                                                                                                                  |
| unit           | `apps/playground` の純粋モジュール、DOM 対話コンポーネント、サンプル Hono ルート、`packages/ui` の `TreeView`                                                         | Vitest（Node / jsdom）        | プロジェクト検証、状態管理、SQL 結果・実行計画、サンプル Hono ルートと依存バージョンの一致、`packages/ui` の `TreeView` を React Compiler でコンパイルできることを確認する                                        |
| unit           | ドキュメントサイトのリンク書き換え（`scripts/build-docs-source.test.mjs`）                                                                                            | `node:test`                   | 掲載文書と外部ファイルのリンク書き換え、実在しないリンク先の保護を確認する（`Docs` ワークフローで実行）                                                                                                           |
| ビルド検証     | `contentId` 重複、未解決・両方向の `related`、シリーズ構造と `order`                                                                                                  | `apps/web` ビルド             | チェック抜けを本番へ出さず、テストではなくビルドを失敗させる                                                                                                                                                      |
| コンポーネント | `packages/ui` の Base・Case コンポーネント（`src/**/*.test.{ts,tsx}`）、`apps/playground` の配置と読み上げ（`src/**/*.browser.test.tsx`、`src/**/*.coarse.test.tsx`） | Vitest Browser Mode           | Playwright Chromium で描画し、当たり判定、配置、読み上げ、フォーカス移動、キー操作、強制カラーモードの見た目を確認する                                                                                            |
| story          | `packages/ui` の story（`src/**/*.stories.tsx`）                                                                                                                      | `@storybook/addon-vitest`     | 全 story が描画エラーなく表示され、a11y アドオン違反が無いことを確認する                                                                                                                                          |
| E2E            | 記事、プレイグラウンド一覧、表示設定、サイトヘッダー、OGP、トップの庭、E2E ヘルパー（`apps/web/e2e/tests/specs/`）                                                    | Playwright                    | ビルド済み `dist/` を配信し、スクロール装飾、吹き出し位置、設定永続化、庭の遷移・舞う物・背景を確認する                                                                                                           |
| E2E            | `packages/ui` カタログの Show code と仕様パネル（`packages/ui/e2e/specs/`）                                                                                           | Playwright                    | Storybook 実験機能 `experimentalCodeExamples` による Show code 表示の回帰を pull request の CI で防ぐ。仕様パネルの選択、3 段階の幅、キーボード操作、明暗のコントラスト比、公開ビルドに編集欄が無いことも確認する |
| 見た目の回帰   | スタイリング変更、トップの止めた庭（16 通りの季節・時間帯）と背景                                                                                                     | エビデンス静止画 / Playwright | 変更前後で画面や WebGL 描画の見た目が意図せず変わらないことを確認する                                                                                                                                             |

- `apps/web` の Astro コンポーネントの単体テストは書かない。静的 HTML を出すだけであり、分岐は `ContentRef` を組む側にある。
- `packages/ui` の React コンポーネントは Browser Mode でテストし、story の `play` は状態作成だけにとどめ、検証は `composeStories` を使う `*.test.tsx` に書く。
- E2E を足すのは、ビルドは通るが表示の意味が誤るケースに限る。[PRD](../docs/PRD.md#success-metrics) の成功条件に対応しない E2E は書かない。
  - 例外として、E2E ヘルパーを実際のブラウザで確認する spec に限り、`apps/web/e2e/tests/specs/e2e-helpers/` に置く。
  - E2E の配置と共有境界は次の ADR に従う。
  - ADR: [E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く](../docs/adr/e2e-per-app.md)
  - カタログの Show code と仕様パネルの E2E は `.github/workflows/e2e.yml` でサイトの E2E と並べて実行し、`pnpm run check` には含めない。
  - `scroll-box-fade.e2e.ts`・`code-copy-feedback.e2e.ts`・`garden-background.e2e.ts` は記事 `article-elements/body-and-figure` に依存する。本文改訂時は参照語を残す。
  - `ink-gate/` で墨の絵の線を変えたら背景 SVG を書き出し直す。コマンドは `pnpm --filter @fukuemon/web exec vitest run src/features/ink-gate -u` である。

### 環境条件別テストの副接尾辞と実行ランナー

特定のブラウザ条件や DOM 環境を要するテストは、ファイル名に副接尾辞を付けて通常の単体テストと区別する。

| 副接尾辞                   | 検証する環境条件・対象                              | 実行ランナーと設定                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `*.browser.test.tsx`       | 実ブラウザでの配置と読み上げの検証                  | `apps/playground/vitest.config.ts` の project `layout`（Vitest Browser Mode、Playwright Chromium）。`unit` から除外                                                                                        |
| `*.coarse.test.tsx`        | 触る端末（`pointer: coarse`）の当たり判定           | `packages/ui/vite.config.ts` の project `component-coarse`（`vp test run`）と `apps/playground/vitest.config.ts` の project `layout-coarse`（Playwright Chromium `hasTouch: true`）。通常 project から除外 |
| `*.forced-colors.test.tsx` | 強制カラーモード（`forced-colors: active`）の見た目 | `packages/ui/vite.config.ts` の project `component`（`vp test run`、Playwright Chromium）。`useForcedColors()` が CDP でメディアを切り替える                                                               |
| `*.tabs.test.tsx`          | DOM 対話を伴うタブ切り替え（例: `SqlConsole`）      | `apps/playground/vitest.config.ts`（Vitest）。ファイル先頭に `// @vitest-environment jsdom` を書き、Node 上の静的描画テストと分離する                                                                      |

### カバレッジの方針

カバレッジの対象ファイル・除外ファイル・閾値の一次情報は各 package の `vitest.config.ts` にある。

- 明示列挙方式は `content-model`・`playground-project`（100%）と `apps/web`・`sql-runtime`・`go-runtime`（90%）である。列挙し忘れたファイルは検査されない。
- `src/**/*.ts` の glob で対象を取る package は、`apps/playground`（90%）、`packages/node-runtime`（90%）、`packages/runtime-bridge`（90%）である。対象外は `coverage.exclude` に書く。
- `packages/content-model` の 3 ファイルに 100% を求める理由は、未解決や両方向の `related`・逆参照・`contentId` 重複の誤りが目視で見抜けないため。
  - packages/content-model の ADR: [@fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする](../packages/content-model/adr/astro-independence.md)
- Node.js 上で動かない起動ファイルと `apps/playground` の `.tsx` はカバレッジ対象から外し、ロジックを別ファイルへ分けてテストする。
  - 対象外は `sql-runtime`・`go-runtime` の `src/worker/{index,worker}.ts` である。`node-runtime` の `src/index.ts`、`runtime-bridge` の `src/relay/main.ts` も外す。
- `packages/go-runtime` の `test` は Vitest の後に `go test` を実行するため `mise.toml` の Go が要る。`packages/sql-runtime` は CI で PGlite 初期化に時間が掛かるため `vitest.config.ts` のタイムアウトを 20 秒に設定している。

## Mocking and Test Data

- `packages/sql-runtime` は本物の PGlite を使い、`packages/runtime-bridge` の中継スクリプトは本物の Unix ドメインソケットで動かす。
- ブラウザ専用 API（unkernel・Web Worker）との境界はテスト用実装やモックで置き換える。置き場は `node-runtime` と `runtime-bridge` の `src/test/` である。
- E2E の画面比較定数と外部リクエストのスタブは `apps/web/e2e/tests/fixtures/` に集約する（詳細は [E2E のテスト](testing/e2e.md#test-data-and-login)）。

確認のための行。
