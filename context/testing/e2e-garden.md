---
type: context
title: トップの庭の E2E
description: トップの庭の testid、SwiftShader での直列実行とタイムアウト特例、Linux 基準スナップショットの再生成手順
status: stable
governs:
  - apps/web/e2e/playwright.config.ts
  - apps/web/e2e/tests/specs/garden/
verified_commit: 59bbee52
---

# トップの庭の E2E

E2E 全体の規約、lint、一般コマンドは [E2E のテスト](e2e.md) に、テスト種別の位置付けは [テスト](../testing.md) にある。

## 庭の Test IDs

- 庭の testid の一覧は、画面仕様書 [top-garden](../../docs/screens/site/top-garden.md) の `## 構成要素` の表を正とする。
- 庭の舞台は `top-garden-stage`、庭内の移動バーは `top-garden-stations`、ヘッダーは `site-header`、トップのフッターは `top-garden-footer`。
- 3 つの文へ移るボタンは `top-garden-station-0`〜`top-garden-station-2`、イントロの「スキップ」は `top-garden-skip`、読み上げ通知は `top-garden-live`。
- 文のセクションは `top-garden-profile`・`top-garden-career`・`top-garden-portfolio`、プロフィール見出しは `top-garden-title`。
- 活動のリンクは `top-garden-activity-<index>`。  
  団体名、肩書き、URL は `apps/web/e2e/tests/fixtures/profile.ts` に置き、リンク先リクエストには同じファイルの `stubActivityPages` が空ページを返す。
- 庭を描く canvas は `top-garden-scene`。舞う物、テーマ変更、幅変更、設定、イントロの E2E が、この canvas の画素を取得する。
- 薄墨の背景は `ink-background`。
- testid の付与先は次のとおり。
  - `apps/web/src/features/profile/`（`ProfileSection.astro`、`CareerSection.astro`、`PortfolioSection.astro`、`activities.logic.ts`）
  - `apps/web/src/features/profile/AchievementList.astro`
  - `apps/web/src/features/profile/ColophonSection.astro`
  - `apps/web/src/features/profile/WorkZooms.astro`
  - `apps/web/src/features/garden-scene/`（`GardenStage.astro`、`overlay/GardenNav.astro`、`overlay/GardenSkip.astro`）
  - `apps/web/src/features/site-settings/SiteSettingsButton.container.tsx`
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
  - 描画に時間が掛かる spec は `test.slow()` で上限を 3 倍にする。  
    `garden-background` は庭表示ケースに付ける。  
    spec 全体で付ける対象は次のとおり。
    - `garden-appearance`
    - `garden-build`
    - `garden-falling`
    - `garden-glass`
    - `garden-glass-unsupported`
    - `garden-intro`
    - `garden-koi`
    - `garden-logo`
    - `garden-scroll`
    - `garden-settings`
    - `garden-stations`
- `page.clock` を使うと `requestAnimationFrame` が 16ms タイマーに替わり画面へのフレーム反映を待たない。本物の `requestAnimationFrame` を待つときは `apps/web/e2e/tests/widgets/waits/presented-frames.ts` の `waitForPresentedFrames` を使う。
- 鯉、波紋、砂の輪の描画は、`apps/web/e2e/tests/widgets/actions/probe-draws.ts` で描画の呼び出しの前後の画素を比べて確認する。
- カメラ移動の動きを確認しない庭の spec は、アニメーションをオフにした設定で開いてから移る（オフ時は 1 フレームで移動が完了する）。
- CI（`.github/workflows/check.yml`）では、`scripts/check-items.mjs` の `shards` に従って `test:garden` を複数の runner に分けて実行する。
  - `scripts/run-check.mjs` が `test:garden` に `--shard` と `--fully-parallel` を渡してテスト単位で分割し、各 runner の中では `workers: 1` で 1 つずつ実行する。
  - CI で失敗したときのテスト結果は `.github/workflows/check.yml` が `garden-test-results-<番号>` の artifact として保存する。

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
