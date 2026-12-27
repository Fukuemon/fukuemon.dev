---
type: context
title: E2E のテスト
description: Playwright の書き方、agent-harness.json 参照、testid、E2E lint と重複モック検査、実行コマンド、テストデータと待ち時間
status: stable
governs:
  - agent-harness.json
  - apps/web/e2e/playwright.config.ts
  - apps/web/e2e/playwright.capture.config.ts
  - apps/web/e2e/playwright.screens.config.ts
  - apps/web/e2e/oxlint.e2e.json
  - apps/web/package.json
  - apps/playground/e2e/playwright.screens.config.ts
  - apps/playground/package.json
  - packages/e2e/oxlint.e2e.json
  - packages/e2e/config.ts
  - .github/workflows/e2e.yml
  - .github/workflows/docs.yml
  - apps/docs-site/e2e/oxlint.e2e.json
  - apps/docs-site/package.json
verified_commit: a5f74b50
---

# E2E のテスト

テスト種別の全体方針は [テスト](../testing.md) に、トップの庭の E2E 特例（庭の testid、SwiftShader 設定、基準スナップショット再生成）は [トップの庭の E2E](e2e-garden.md) にある。

## Test Tool

E2E は Playwright（`@playwright/test`）で書く。  
`agent-harness.json` の `e2e.dir` は `apps/web/e2e` である。  
層ディレクトリ（`specs/`・`selectors/`・`widgets/`・`fixtures/`）は `apps/web/e2e/tests/` 配下に置く。  
カタログの E2E は `packages/ui/e2e/` に置き、E2E lint は当てないが spec 名は同じく `*.e2e.ts` にする。

- 要素は testid（`getByTestId`）で拾い、確認は `expect(locator)` の自動待ちに任せる。
- 画面の文字を定数で比べるときは `apps/web/e2e/tests/fixtures/` の定数（プレイグラウンドは `playground.ts`、活動は `profile.ts`）を確認の両側に渡し、DOM から値を読んで比べない。
  - 記事一覧から記事を開く `open-article.e2e.ts` は定数を使わず、`toHaveText(/\S/)` などで見出しの存在を確認する。

## Test IDs

- testid は `<画面 ID>-<領域>-<役割>` の形にそろえる。画面ごとの一覧は画面仕様書（`docs/screens/<機能>/<画面 ID>.md`）の `## 構成要素` の表が正で、付け方は [画面仕様書の規約](../../docs/screens/rules.md#要素-id-の付け方) にある。
- 画面をまたぐ部品は画面 ID を前に付けない。薄墨の背景は `ink-background` である。
  - ヘッダーは `site-header`・`site-header-bar`・`site-header-logo` で、リンクは `site-header-nav-<id>` である。
  - 付与先は `apps/web/src/shared/site-header/SiteHeader.astro` である。
  - ヘッダーの「記事」と「プレイグラウンド」は、リンクの役割と表示名も確認するため `selectors/site-header.ts` の関数で指す。
- 記事の行は `ArticleRow.astro` が受け取った画面 ID から testid を作り、記事一覧とシリーズの詳細が同じ部品を使う。
  - 行は `<画面 ID>-row-<contentId>`、題のリンクは `<画面 ID>-open-<contentId>`、シリーズは `<画面 ID>-series-<contentId>` である。
  - `@fukuemon/ui` の `Link` は `data-testid` を `<a>` へ透過する。
- 記事本文の実行環境の埋め込みは、`rehype-playground.adapter.ts`（`apps/web/src/features/playground-catalog/`）が付ける。
  - 枠は `article-detail-embed-<name>`、起動のボタンは `article-detail-playground-open-<name>` である。
- 表示設定の testid は `apps/web/src/features/site-settings/` の `SiteSettingsButton.container.tsx` と `SiteSettingsPopover.astro` に付ける。
  - 開くボタンは `top-garden-settings-open`、設定面は `site-settings-dialog` である。
  - スイッチとボタンは `site-settings-dialog-motion`・`site-settings-dialog-garden`・`site-settings-dialog-intro-again` である。
  - 季節と時間帯の帯は `site-settings-dialog-season` と `site-settings-dialog-time` である。
  - 帯内のボタンは `site-settings-dialog-season-<値>` と `site-settings-dialog-time-<値>`（`auto` または季節・時間帯の区分）である。
  - 開く前に設定を保存した状態にするときは `tests/widgets/actions/preset-settings.ts` の `presetSettings` を使う。
- トップの庭の testid は [トップの庭の E2E](e2e-garden.md#庭の-test-ids) にある。
- testid を付けられない要素（Markdown 変換が作る表・図・コードブロックや、複数要素の集合、OGP メタなど）は `apps/web/e2e/tests/selectors/` にまとめる。

## Lint Rule Options

規則本体は `packages/e2e/lint/e2e-authoring-rule.mjs` にあり、`oxlint-plugin.mjs` が Oxlint プラグインとして包む。  
どちらもスキル `setup-e2e-lint` 由来である。  
Oxlint の設定は、サイト、ドキュメントサイト、共有層の `oxlint.e2e.json`（`apps/web/e2e/`、`apps/docs-site/e2e/`、`packages/e2e/`）にある。それぞれ `tests/**/*.ts` だけに当てる。

- 設定ファイル名を `.oxlintrc.json` にしない。ルートの Oxlint が入れ子設定として読み込み、E2E ファイルへルート `oxlint.config.ts` の規則が当たらなくなるため。
- 規則へ渡すオプションは `testsDir` と `fixedWaitAllowedFiles` である。
  - `apps/web`: `testsDir` は `"e2e/tests"`、`fixedWaitAllowedFiles` は `["e2e/tests/fixtures/delay-response.ts"]`。
  - `apps/docs-site`: `testsDir` は `"e2e/tests"`。
  - `packages/e2e`: `testsDir` は `"tests"`、`fixedWaitAllowedFiles` は `["tests/fixtures/caption.ts"]`。
- 規則は `*.e2e.ts` のファイル名で spec を判別するため、spec はこの名前にそろえる。
- 複数 spec 間の重複モック関数は `packages/e2e/lint/find-duplicate-mocks.ts` で検出する。`apps/web/package.json` の `lint:e2e` では `--mock-function` に次の 3 件を渡す。
  - `stubPlayground`（`apps/web/e2e/tests/fixtures/stub-playground.ts`）
  - `stubActivityPages`（`apps/web/e2e/tests/fixtures/profile.ts`）
  - `delayResponse`（`apps/web/e2e/tests/fixtures/delay-response.ts`）
- 実行コマンドは `pnpm run lint:e2e` であり、`pnpm run check` も同じ lint を実行する。

## Running Tests

サイトの E2E はビルド済み `apps/web/dist/` を `astro preview` で配信して実行し、dev server を対象にしない。

```sh
pnpm --filter @fukuemon/web run build
pnpm --filter @fukuemon/web e2e
```

- 配信ポートは実行ごとに空きポートを自動選択し、`PREVIEW_PORT` で固定できる。`BASE_URL` を渡したときは配信を立てない。
- `apps/web/e2e/playwright.config.ts` は `chromium` と `garden` の 2 project を持つ。`pnpm --filter @fukuemon/web e2e` は `chromium`（`tests/specs/garden/` 以外）だけを実行し、`garden` は [トップの庭の E2E](e2e-garden.md) のコマンドで実行する。
- E2E の型チェックは `pnpm --filter @fukuemon/web typecheck`（`astro check` の後に `tsc -p e2e/tsconfig.json`）で行う。
- ルートの `pnpm run test:e2e` はサイトの E2E の後にカタログの Show code E2E（`pnpm --filter @fukuemon/ui e2e`）を実行する。カタログ側は Storybook をビルドしてポート 6126 で配信するため、ポート使用中は起動に失敗する。
- CI は `.github/workflows/e2e.yml` が pull request のみで `pnpm run test:e2e` を実行する（`develop` への push では流さない）。`pnpm run check` は `lint:e2e` と `test:garden` だけを実行する。
- サイト撮影の設定は `apps/web/e2e/playwright.capture.config.ts`（`captureConfig`）にある。字幕関数は `packages/e2e/tests/fixtures/caption.ts`、出力先は `apps/web/e2e/tests/evidence/`（Git 非追跡）である。

  ```sh
  pnpm --filter @fukuemon/web capture
  node .agents/skills/capture-evidence/scripts/collect.mts apps/web/e2e/tests/evidence/.playwright/改修後.json apps/web/e2e/tests/evidence
  ```

- カタログの E2E の config は project `chromium` と `acceptance` を持つ。`pnpm --filter @fukuemon/ui e2e` は `chromium` だけを実行し、`specs/acceptance/` の受け入れの spec を実行しない。
- ドキュメントサイトの E2E は受け入れの spec（project `acceptance`）だけを持ち、CI では流さない。流すときは、組み立てた `apps/docs-site/dist/` を `wrangler dev --local` で配信する。撮り方は [エビデンス](evidence.md#verification-scenarios) にある。

  ```sh
  pnpm --filter @fukuemon/docs-site run build
  pnpm --filter @fukuemon/docs-site e2e
  ```

- 画面仕様のスナップショットは `apps/web/e2e/playwright.screens.config.ts` と `apps/web/e2e/screens/web-screens.capture.ts` で撮る。
  - 撮る状態と、状態ごとに出ない構成要素は spec の `TARGETS` に並べる。仕様書に状態を足したときは、ここにも足す。
  - `pnpm run capture:screens` は構成要素の表を生成してからサイトをビルドする。  
    続けて、番号の無い画像と番号付きの画像（`.marked.png`）を撮り、画面仕様書の `## 画面` を生成し直す。
  - 撮った PNG と生成し直した仕様書を一緒にコミットする。
  - ビルドした HTML に出ない構成要素の一覧は `apps/web/e2e/screens/unbuilt-elements.ts` に置く。
  - CI は撮り直さず、`.github/workflows/docs.yml` が `check:screens:snapshots`、`check:screens:elements`、`check:screens` で整合だけを確認する。
- `apps/playground` の画面仕様は、`apps/playground/e2e/` の次の 2 つで撮る。
  - 設定は `playwright.screens.config.ts`、撮影のコードは `screens/playground-screens.capture.ts` である。
  - 配信は `vp preview` なので、撮る前にビルドする。
  - Node の実行環境は、外部のイメージとプレビューの origin を使う。そのため、ルートの `capture:screens` には含めない。
  - 撮った後は、仕様書の `## 画面` を生成し直す。
  - 出力先は環境変数 `SCREENS_SNAPSHOTS_DIR` で変更する。
    相対パスは撮影を実行するディレクトリから解決されるため、絶対パスで渡す。

  ```sh
  pnpm --filter @fukuemon/playground run build
  pnpm --filter @fukuemon/playground run capture:screens
  pnpm run build:screens:snapshots
  ```

- `apps/playground` の撮影では画面に表示されている `data-element` を `apps/playground/e2e/screens/captured-elements/<画面 ID>.json` に出力する。
  - 撮る画面と状態は `screens/captured-states.ts` に並べる。撮影コードの状態とずれると、撮影が失敗する。
  - 撮れない構成要素と親にしない構成要素は `screens/unrendered-elements.ts` に書く。撮れない構成要素は、未実装のものと撮る状態に出ないものを指す。
  - 撮った後に、次のコマンドで 7 画面の構成要素の表と照合する。
    出力した JSON は Git で追跡しないため、CI ではこのコマンドを実行しない。

  ```sh
  node apps/playground/e2e/screens/check-elements.mts
  ```

## Test Data and Login

公開静的サイトのためログイン機能はない。  
画面検証の定数と外部 URL スタブは `apps/web/e2e/tests/fixtures/` に集約する。  
プレイグラウンドは `playground.ts`・`stub-playground.ts`、活動は `profile.ts`、庭の時刻は `garden-time.ts`、遅延は `delay-response.ts` に置く。

## Timeouts

project `chromium` は Playwright デフォルトの待ち時間を使い、固定の待ちは E2E lint で禁止する（`fixedWaitAllowedFiles` の 2 ファイルのみ例外）。  
project `garden` のタイムアウト特例は [トップの庭の E2E](e2e-garden.md#実行と-swiftshader-の特例) にある。  
CI で E2E が失敗したときのテスト結果は `.github/workflows/e2e.yml` が `e2e-test-results` artifact（保持 7 日）として保存する。
