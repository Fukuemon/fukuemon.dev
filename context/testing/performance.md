---
type: context
title: トップ性能計測・環境条件・必須テスト
description: トップページの Lighthouse とイントロ計測、テスト実行環境条件、vitest --since-last-run の制約、必須テストとテストの書き方
status: stable
governs:
  - scripts/measure-top-lighthouse.mjs
  - scripts/measure-top-intro.mjs
  - scripts/measure-top-scroll.mjs
  - apps/web/scripts/lighthouse-judge.ts
verified_commit: 8bf366de
---

# トップ性能計測・環境条件・必須テスト

テスト種別の責務、副接尾辞、カバレッジ方針は [テスト](../testing.md) にある。

## トップの性能計測

トップの Lighthouse 値は、リポジトリ直下で `pnpm run build` の後に `pnpm run measure:top` で測る。  
最初の訪問のイントロは Lighthouse の記録終了より後まで続くため、最長タスクとコマ落ちは `pnpm run measure:top-intro` で測る。  
新しい庭のスクロール中のコマの間隔は、`pnpm --filter @fukuemon/web run build:scroll` の後に `pnpm run measure:top-scroll` で測る。  
引数と計測条件の詳細は `scripts/measure-top-lighthouse.mjs`、`scripts/measure-top-intro.mjs`、`scripts/measure-top-scroll.mjs` の先頭コメントにある。

- いずれのスクリプトも Playwright の Chromium を使う。`measure:top`（引数なし時）、`measure:top-intro`、`measure:top-scroll` は GPU を Metal で描くため macOS で実行する。
- `measure:top-scroll` は、計測用の `requestAnimationFrame` が、最初にスクロール位置が動いたコマから最後の位置を描いたコマまで進んだ間隔を測る。
  - 待機中に描画を間引く区間ではなく、スクロールでカメラが追従している区間の間隔であり、結果 JSON にはスクロール前後の canvas の幅と高さも残す。
- 結果の出力先 `lighthouse-results/`、`intro-results/`、`scroll-results/` は Git で追跡しない。

PRD の性能要求の合否は、[apps/web の top-lighthouse-measurement](../../apps/web/adr/top-lighthouse-measurement.md) の条件で判定する。

- apps/web の ADR: [トップの Lighthouse の合否を、Metal の GPU と simulate のスロットリングで 5 回測った中央値で判定する](../../apps/web/adr/top-lighthouse-measurement.md)
- 庭を出すトップは引数なしで、庭を出さないトップは `--visit reduced-motion` だけを付けて測る。ほかの引数を付けた値は合否に使わない。
  - 合否に使える条件で測ったかは、summary の `adrConditions` が `true` かで確認する。
- 合否には `lighthouse-results/` の `<日時>-<条件>-summary.json` の `judged.median` を使う。同じファイルの `median` は全試行の中央値であり合否に使わない。
  - `judged` は庭を出すトップで `lcpIsFcp` の回を除いて中央値を取る。除いた回数は `excludedRuns` に、残った回数は `keptRuns` に入る。
  - 全ての回を除いたときは `judged.median` が `null` になり、途中の回が失敗したときは `judged` を書かない。
  - `excludedRuns` が 3 以上のときは 5 回を 1 度だけ測り直す。測り直しても 3 以上のときは判定せず、その事実を記録する。
- トップの性能を変える pull request には、合否の値に加えて `--throttling devtools` で測った値を参考に添える。
- 値は手元の負荷で変わり本番配信とも異なるため、結果 JSON には実行前後のロードアベレージと Lighthouse の `benchmarkIndex` を記録する。
  - 2 回目以降の訪問として再現するのは `fd-top-seen` の値だけであり、本番の `/_astro/` キャッシュとは通信条件が違う。

## Runtime Requirements

- unit test は Node.js 上で動かし、ブラウザ環境を要求しない。
  - 例外として、`apps/playground` で DOM を組むテストはファイル先頭に `// @vitest-environment jsdom` を書いて jsdom 上で動かす。
  - `packages/ui` のコンポーネントと story のテストは、Browser Mode で Playwright の Chromium 上で動かす。
- ローカル環境では単体テストを `pnpm exec vitest run --since-last-run`（package ディレクトリで実行）で絞って流してよい。
  - experimental フラグであり、Vitest 更新で挙動が変わりうる。前回の同フラグ実行以降に読んだファイルが変わったテスト、記録の無いテスト、前回失敗したテストだけが対象になる。
  - フラグを付けない実行は、`--since-last-run` の記録を更新しない。
  - `--coverage` を付けない。読んだファイルだけが集計されカバレッジ閾値の判定が全体実行と変わるため。
  - `packages/ui` では使えない。`packages/ui` の Vitest は `vite-plus` 同梱版（5.1 未満）であり、Browser Mode は記録を持たない。
  - テストが `fs` で読むファイル（`_headers`、`sign.svg`、書体ファイル等）の変更、新規ファイル（`.env` や `__mocks__`）の追加、古い mtime での置き換えは検出しない。疑わしいときはフラグなしで全件流す。
  - CI と E2E では使わない。CI の checkout には前回記録が無く毎回全件実行になる。
- E2E はビルド済みの `dist/` を静的に配信して実行し、dev server を対象にしない。Astro の dev と build で出力が違う場合があり本番側を検査するため。
- 見た目の回帰の配信ポートと環境変数は [E2E のテスト](e2e.md) にある。
- 外部の視覚回帰サービスは使わない。
  - 見た目の回帰は Playwright のスナップショット比較（`toHaveScreenshot`）で確認する。
    - トップの庭の基準スナップショットと再生成の手順は [トップの庭の E2E](e2e-garden.md#基準スナップショットと再生成) にある。
  - 画面仕様のスナップショットと仕様書の整合は `pnpm run check:screens:snapshots` で確認する。

## Required Tests

- 追加した分岐は、その分岐を誤ったときに失敗するテストで踏む。テストファーストは求めない。
- 明示列挙方式の package に新しい純粋モジュールを足したら、テストと同時に `vitest.config.ts` の `coverage.include` へ加える。
- スタイリングに触れる変更では、見た目の回帰を確認する。
- リリース前には CI の `pnpm run check` を通す（deploy 条件は [デプロイ・apply 条件とシークレット](../operations/deploy.md#deployment-conditions) にある）。

次のテストは書かない。

- 実装を誤っても失敗しないテスト。カバレッジを満たすためだけのテストは保守の手間だけを増やす。
- フレークするテスト。直すか消す。1 名の運用では無視されるテストはノイズになる。

チェックが実行されなかったことを通過として扱わない（扱いは [共有設定とチェックの規約](../conventions/checks.md#チェックの実行点とツールに合わせる書き方) にある）。

## テストの書き方

- テスト名は条件と結果を述べ、名前だけで何を誤ったかが分かるように周囲の言い回しにそろえる。
- 1 つのテストに `expect` を 1 つ置き、Arrange・Act・Assert の順に並べる。テーブル駆動のテストも 1 行を 1 テストとして同じ規則に従う。
- 構造を持つ結果は `toStrictEqual` を使い、1 つの `expect` で全体を比べる。フィールドごとの比較は最初の不一致で止まり残りを隠す。
