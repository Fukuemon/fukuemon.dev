---
type: context
title: トップの庭の E2E
description: トップの庭の testid、SwiftShader での直列実行とタイムアウト特例、Linux 基準スナップショットの再生成手順
status: stable
governs:
  - apps/web/e2e/playwright.config.ts
  - apps/web/e2e/playwright.scroll.config.ts
  - apps/web/e2e/tests/specs/garden/
verified_commit: 59bbee52
---

# トップの庭の E2E

E2E 全体の規約、lint、一般コマンドは [E2E のテスト](e2e.md) に、テスト種別の位置付けは [テスト](../testing.md) にある。

## 庭の Test IDs

- 庭の testid の一覧は画面仕様書 [top-garden](../../docs/screens/site/top-garden.md) の `## 構成要素` の表が正である。
- 庭の舞台は `top-garden-stage`、庭内の移動帯は `top-garden-stations`、ヘッダーは `site-header`、トップのフッターは `top-garden-footer` である。
- 3 つの文へ移るボタンは `top-garden-station-0`〜`top-garden-station-2`、イントロの「スキップ」は `top-garden-skip`、読み上げ通知は `top-garden-live` である。
- 文のセクションは `top-garden-profile`・`top-garden-career`・`top-garden-portfolio`、プロフィール見出しは `top-garden-title` である。
- 活動のリンクは `top-garden-activity-<index>` である。団体名と URL は `apps/web/e2e/tests/fixtures/profile.ts` に置き、リンク先リクエストには同じファイルの `stubActivityPages` が空ページを返す。
- 庭を描く canvas は `top-garden-scene`（舞う物・テーマ変更・幅変更の E2E が画素取得に使う）、薄墨の背景は `ink-background` である。
- testid の付与先は次のファイルである。
  - `apps/web/src/features/profile/`（`ProfileSection.astro`、`CareerSection.astro`、`PortfolioSection.astro`、`activities.logic.ts`）
  - `apps/web/src/features/garden-scene/`（`GardenStage.astro`、`GardenNav.astro`、`GardenSkip.astro`）
  - `apps/web/src/features/ink-gate/InkGate.astro`
  - `apps/web/src/shared/ink-background/InkBackground.astro`
  - `apps/web/src/shared/site-header/SiteHeader.astro`
  - `apps/web/src/pages/index.astro`

## 実行と SwiftShader の特例

`apps/web/e2e/tests/specs/garden/` の spec は、`apps/web/dist/` を `astro preview` で配信して実行する。  
設定は `apps/web/e2e/playwright.config.ts` の project `garden` を使う。  
E2E lint の規則も同様に掛かり、CI では `pnpm run check` がビルド後に実行する。

```sh
pnpm run build
pnpm run test:garden
```

- 配信ポートは実行ごとに空きポートを選ぶため、別 worktree の preview と並列実行できる。ポートを固定するときは `PREVIEW_PORT`（1〜65535 の整数、不正値はエラーで停止）を渡し、`BASE_URL` を渡したときは配信を立てない。
- 庭は WebGL で描くため、GPU 差を排して再現できるよう project `garden` は Chromium に SwiftShader を使わせる。
  - SwiftShader は 1 フレームの描画が遅いため、`fullyParallel: false`・`workers: 1` で 1 つずつ実行する（2 worker 並列では遅延してタイムアウトする）。
  - カメラ移動の待ちがデフォルトの 5 秒を超えるため、`expect.timeout` は 45 秒に設定する。
  - 描画に時間が掛かる spec は `test.slow()` で上限を 3 倍にする。対象は `garden-appearance`・`garden-falling`・`garden-intro`・`garden-settings`・`garden-stations` と `garden-background` の庭表示ケースである。
- `page.clock` を使うと `requestAnimationFrame` が 16ms タイマーに替わり画面へのフレーム反映を待たない。本物の `requestAnimationFrame` を待つときは `apps/web/e2e/tests/widgets/waits/presented-frames.ts` の `waitForPresentedFrames` を使う。
- カメラ移動の動きを確認しない庭の spec は、アニメーションをオフにした設定で開いてから移る（オフ時は 1 フレームで移動が完了する）。

## 新しい庭の spec

`garden-scroll.e2e.ts` は、URL の引数 `garden=scroll` の庭を確認する。  
環境変数 `PUBLIC_GARDEN_SCROLL` を付けて `apps/web/.dist-scroll/` にビルドし、`apps/web/e2e/playwright.scroll.config.ts` で実行する。  
環境変数を付けないビルドには、この庭が入らない（`pnpm run check:garden-bundle` が確認する）。

```sh
pnpm --filter @fukuemon/web run e2e:garden-scroll
```

## 基準スナップショットと再生成

- 基準スナップショットは `apps/web/e2e/tests/specs/garden/__screenshots__/<spec のファイル名>/` に Linux で作った 1 枚だけを置く。
  - 比較では全体の 1% までのピクセル差を許す（`maxDiffPixelRatio`）。
  - 合否は CI の Linux で決める。本文にシステムフォントを使うため macOS の Chromium では文字差で 1% を超えることがあり、macOS の失敗結果は合否に使わない。
- 場面を変更して基準スナップショットを作り直すときは、CI と同じ Linux の Playwright イメージ（バージョンは `@playwright/test` に合わせる）を使う。
  - 別のターミナルで `python3 -m http.server` を起動して `apps/web/dist/` を配信し、コンテナから `host.docker.internal` 経由で更新し、終了後に配信を止める。

```sh
pnpm run build
python3 -m http.server 4400 --bind 127.0.0.1 --directory apps/web/dist
docker run --rm --platform linux/amd64 --ipc=host -v "$PWD":/work -w /work/apps/web \
  -e BASE_URL=http://host.docker.internal:4400 mcr.microsoft.com/playwright:v1.64.1-noble \
  node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project garden --update-snapshots
```
