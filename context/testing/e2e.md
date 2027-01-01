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
  - apps/playground/e2e/playwright.config.ts
  - apps/playground/e2e/playwright.screens.config.ts
  - apps/playground/e2e/oxlint.e2e.json
  - apps/playground/package.json
  - packages/e2e/oxlint.e2e.json
  - packages/e2e/config.ts
  - .github/workflows/e2e.yml
  - .github/workflows/docs.yml
  - apps/docs-site/e2e/oxlint.e2e.json
  - apps/docs-site/package.json
verified_commit: a1de60a3
---

# E2E のテスト

テスト種別の全体方針は [テスト](../testing.md) に、トップの庭の E2E 特例（庭の testid、SwiftShader 設定、基準スナップショット再生成）は [トップの庭の E2E](e2e-garden.md) にある。

## Test Tool

E2E は Playwright（`@playwright/test`）で書く。  
`agent-harness.json` の `e2e.dir` は `apps/web/e2e` である。  
層ディレクトリ（`specs/`・`selectors/`・`widgets/`・`fixtures/`）は `apps/web/e2e/tests/` 配下に置く。  
カタログの E2E は `packages/ui/e2e/` に置き、E2E lint は当てないが spec 名は同じく `*.e2e.ts` にする。  
プレイグラウンドの E2E と axe（`@axe-core/playwright`）のテストは `apps/playground/e2e/tests/` に置き、spec 名は同じく `*.e2e.ts` にする。

- 要素は testid（`getByTestId`）で取得し、確認は `expect(locator)` の自動待機に任せる。
- 画面の文字を定数で比べるときは `apps/web/e2e/tests/fixtures/` の定数（プレイグラウンドは `playground.ts`、活動は `profile.ts`）を確認の両側に渡し、DOM から値を読んで比べない。
  - 記事一覧から記事を開く `open-article.e2e.ts` は定数を使わず、`toHaveText(/\S/)` などで見出しの存在を確認する。

## Test IDs

- testid は `<画面 ID>-<領域>-<役割>` の形にそろえる。画面ごとの一覧は画面仕様書（`docs/screens/<機能>/<画面 ID>.md`）の `## 構成要素` の表が正で、付け方は [画面仕様書の規約](../../docs/screens/rules.md#要素-id-の付け方) にある。
- 画面をまたぐ部品は画面 ID を前に付けない。薄墨の背景は `ink-background`。
  - ヘッダーは `site-header`・`site-header-bar`・`site-header-logo`、リンクは `site-header-nav-<id>`。
  - 付与先は `apps/web/src/shared/site-header/SiteHeader.astro`。
  - ヘッダーの「記事」と「プレイグラウンド」は、リンクの役割と表示名も確認するため `selectors/site-header.ts` の関数で指す。
- 記事の行は `ArticleRow.astro` が受け取った画面 ID から testid を作り、記事一覧とシリーズの詳細が同じ部品を使う。
  - 行には `<画面 ID>-row-<contentId>`、リンクには `<画面 ID>-open-<contentId>` を付ける。記事一覧では行全体のリンクに、シリーズの詳細ではタイトルのリンクに付ける。
  - 記事の詳細の終わりにあるシリーズのページへのリンクには `article-detail-series-link` を付ける。
  - `@fukuemon/ui` の `Link` は `data-testid` を `<a>` へ透過する。
- 記事本文の実行環境の埋め込みは、`rehype-playground.adapter.ts`（`apps/web/src/features/playground-catalog/`）が付ける。
  - 埋め込み枠は `article-detail-embed-<name>`、起動ボタンは `article-detail-playground-open-<name>`。
- 表示設定の testid は `apps/web/src/features/site-settings/` の `SiteSettingsButton.container.tsx` と `SiteSettingsPopover.astro` に付ける。
  - 開くボタンは `top-garden-settings-open`、設定ダイアログは `site-settings-dialog`。
  - スイッチとボタンは `site-settings-dialog-motion`・`site-settings-dialog-garden`・`site-settings-dialog-intro-again`。
  - 季節と時間帯のバーは `site-settings-dialog-season` と `site-settings-dialog-time`。
  - バー内のボタンは `site-settings-dialog-season-<値>` と `site-settings-dialog-time-<値>`（`auto` または季節・時間帯の区分）。
  - 開く前に設定を保存した状態にするときは `tests/widgets/actions/preset-settings.ts` の `presetSettings` を使う。
- トップの庭の testid は [トップの庭の E2E](e2e-garden.md#庭の-test-ids) にある。
- testid を付けられない要素（Markdown 変換が作る表・図・コードブロックや、複数要素の集合、OGP メタなど）は `apps/web/e2e/tests/selectors/` にまとめる。

## Lint Rule Options

規則本体は `packages/e2e/lint/e2e-authoring-rule.mjs` にあり、`oxlint-plugin.mjs` が Oxlint プラグインとして包む。  
どちらもスキル `setup-e2e-lint` 由来である。  
Oxlint の設定 `oxlint.e2e.json` は、`apps/web/e2e/`、`apps/docs-site/e2e/`、`apps/playground/e2e/`、`packages/e2e/` にある。  
それぞれ `tests/**/*.ts` だけに当てる。

- 設定ファイル名を `.oxlintrc.json` にしない。ルートの Oxlint が入れ子設定として読み込み、E2E ファイルへルート `oxlint.config.ts` の規則が当たらなくなるため。
- 規則へ渡すオプションは `testsDir` と `fixedWaitAllowedFiles`。
  - `apps/web`: `testsDir` は `"e2e/tests"`、`fixedWaitAllowedFiles` は `["e2e/tests/fixtures/delay-response.ts"]`。
  - `apps/docs-site`: `testsDir` は `"e2e/tests"`。
  - `apps/playground`: `testsDir` は `"e2e/tests"`。
  - `packages/e2e`: `testsDir` は `"tests"`、`fixedWaitAllowedFiles` は `["tests/fixtures/caption.ts"]`。
- 規則は `*.e2e.ts` のファイル名で spec を判別するため、spec はこの名前にそろえる。
- 複数 spec 間の重複モック関数は `packages/e2e/lint/find-duplicate-mocks.ts` で検出する。`apps/web/package.json` の `lint:e2e` では `--mock-function` に次を渡す。
  - `stubPlayground`（`apps/web/e2e/tests/fixtures/stub-playground.ts`）
  - `stubActivityPages`（`apps/web/e2e/tests/fixtures/profile.ts`）
  - `delayResponse`（`apps/web/e2e/tests/fixtures/delay-response.ts`）
- `apps/playground/package.json` の `lint:e2e` では、`--mock-function` に次を渡す。
  - `fakeRuntimeBackend`（`apps/playground/e2e/tests/fixtures/code-page.ts`）
- 実行コマンドは `pnpm run lint:e2e`（`apps/web`、`apps/docs-site`、`apps/playground`、`packages/e2e` が対象）であり、`pnpm run check` も同じ lint を実行する。

## Running Tests

サイトの E2E はビルド済み `apps/web/dist/` を `astro preview` で配信して実行し、dev server を対象にしない。

```sh
pnpm --filter @fukuemon/web run build
pnpm --filter @fukuemon/web e2e
```

- サイトの配信ポートは実行ごとに空きポートを自動選択し、`PREVIEW_PORT` で固定できる。
  - `BASE_URL` を渡したときはサイトの配信を立てない。
  - `apps/web/e2e/playwright.config.ts` の `webServer` は、`apps/playground` の `vp dev` も起動する。  
    `BASE_URL` を渡したときも起動する。
- `apps/web/e2e/playwright.config.ts` は `chromium`、`real-frame`、`garden` の project を持つ。
  - `chromium` は `tests/specs/garden/` と `*-real-frame.e2e.ts` を除く spec を実行する。
  - `real-frame` は `*-real-frame.e2e.ts` を実行し、`apps/web/e2e/tests/fixtures/real-playground.ts` の `connectRealPlayground` を使う。
    - サイトの origin は `BASE_URL` の指定先（指定が無ければローカル環境の `astro preview`）に接続する。
    - 埋め込み枠の origin はローカル環境の `apps/playground` の `vp dev` に接続する。
  - `pnpm --filter @fukuemon/web e2e` は `chromium` と `real-frame` を実行する。
  - `garden` は [トップの庭の E2E](e2e-garden.md) のコマンドで実行する。
- E2E の型チェックは `pnpm --filter @fukuemon/web typecheck`（`astro check` の後に `tsc -p e2e/tsconfig.json`）で行う。
- ルートの `pnpm run test:e2e` はサイト、カタログ（`@fukuemon/ui`）、プレイグラウンド（`@fukuemon/playground`）の E2E を順に実行する。カタログ側は Storybook をビルドしてポート 6126 で配信するため、ポート使用中は起動に失敗する。
- プレイグラウンドの E2E（`pnpm --filter @fukuemon/playground e2e`）は `apps/playground/e2e/playwright.config.ts` で実行する。
  - Node の実行環境を `apps/playground/e2e/tests/fixtures/` の偽物（`fakeRuntimeBackend`）に差し替えるため、モジュールごとに配信する `vp dev` を起動する。
  - 配信ポートは実行ごとに空きポートを選び、`PREVIEW_PORT` で固定できる。`BASE_URL` を渡したときは配信を立てない。
  - 型チェックは `pnpm --filter @fukuemon/playground typecheck`（`tsc --noEmit` の後に `tsc -p e2e/tsconfig.json`）で行う。
- CI は `.github/workflows/e2e.yml` が pull request のみでサイト、カタログ、プレイグラウンドの E2E を別のジョブに分けて並列に実行し、`develop` への push では実行しない。
  - `fail-fast: false` のため、1 つが失敗しても残りのジョブは最後まで実行され、結果をまとめるジョブ `e2e` が全体の合否を判定する。
  - 変更が `scripts/e2e-scope.mjs` の `UNRELATED` に当たる文書だけの pull request では E2E の実行を省く。
  - `pnpm run check` は E2E 関連の項目のうち `lint:e2e` と `test:garden` だけを実行する。
- サイト撮影の設定は `apps/web/e2e/playwright.capture.config.ts`（`captureConfig`）にある。字幕関数は `packages/e2e/tests/fixtures/caption.ts`、出力先は `apps/web/e2e/tests/evidence/`（Git 非追跡）。

  ```sh
  pnpm --filter @fukuemon/web capture
  node .agents/skills/capture-evidence/scripts/collect.mts apps/web/e2e/tests/evidence/.playwright/改修後.json apps/web/e2e/tests/evidence
  ```

- カタログの E2E の config は project `chromium` と `acceptance` を持つ。`pnpm --filter @fukuemon/ui e2e` は `chromium` だけを実行し、`specs/acceptance/` の受け入れの spec を実行しない。
- ドキュメントサイトの E2E は受け入れの spec（project `acceptance`）だけを持ち、CI では実行しない。実行するときは、ビルドした `apps/docs-site/dist/` を `wrangler dev --local` で配信する。撮り方は [エビデンス](evidence.md#verification-scenarios) にある。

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

### プレイグラウンドの画面仕様の撮影

`apps/playground` の画面仕様は、`apps/playground/e2e/` にある設定と撮影コードで撮る。  
設定は `playwright.screens.config.ts`、撮影コードは `screens/playground-screens.capture.ts` である。  
配信は `vp preview` で行い、Node の実行環境が外部のイメージとプレビューの origin を使うため、ルートの `capture:screens` には含めない。  
配信中の 2 つの origin は `localhost` からのリクエストを受けないため、通常のビルドと自動ポートでは撮れない（[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#ローカル環境で-node-の実行環境を動かす)）。

撮影に使う環境変数と設定は次のとおり。

- `apps/playground/e2e/playwright.screens.config.ts` は `SCREENS_BROWSER_CHANNEL` と `SCREENS_CERT_SPKI` を受け取る。ポートは `packages/e2e/config.ts` の `previewPort` が `PREVIEW_PORT` で受け取る。どれも渡さなければ、動きは変わらない。
- `apps/playground/src/shared/lib/runtime-origins.ts` で origin を差し替える。  
  `VITE_DEPLOY_TARGET=dev` のビルドだけ、`VITE_RUNTIME_IMAGES_ORIGIN` と `VITE_PREVIEW_ORIGIN` が使える。
- headless shell ではプレビューが表示されないため、`SCREENS_BROWSER_CHANNEL` には `chromium` を渡す。

コマンドはリポジトリのルートで、bash で実行する。

1. Git で追跡しない置き場（`.ai-out/` 配下など）を決め、`localhost` の自己署名証明書と鍵を作る。

   ```sh
   DIR="$PWD/.ai-out/screens-https"
   mkdir -p "$DIR"
   openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=localhost \
     -addext subjectAltName=DNS:localhost -keyout "$DIR/key.pem" -out "$DIR/cert.pem"
   ```

2. 撮影が使う 3 教材のイメージを、ローカル環境の R2 のエミュレーターに入れる。

   ```sh
   for id in node-http article-elements-playground-node-db.node-pg article-elements-playground-node.node-server; do
     base=https://dev-runtime-images.fukuemon.dev/images
     mkdir -p "$DIR/images/node"
     curl -fsS "$base/node/$id.json" -o "$DIR/images/node/$id.json"
     files=$(node -p 'const m = require(process.argv[1]); [m.kernel.path, m.os.path, m.nm.path].join("\n")' "$DIR/images/node/$id.json")
     for key in "node/$id.json" $(echo "$files"); do
       mkdir -p "$(dirname "$DIR/images/$key")"
       case $key in
         *.wasm) encoding=br ;;
         *) encoding=identity ;;
       esac
       curl -fsS -H "Accept-Encoding: $encoding" "$base/$key" -o "$DIR/images/$key"
       pnpm --filter @fukuemon/runtime-images exec wrangler r2 object put "fukuemon-dev-runtime-images-dev/images/$key" \
         --env dev --local --file "$DIR/images/$key"
     done
   done
   ```

3. プレビューとプレイグラウンドをビルドする。

   ```sh
   pnpm --filter @fukuemon/preview run build
   VITE_DEPLOY_TARGET=dev VITE_RUNTIME_IMAGES_ORIGIN=https://localhost:8791 VITE_PREVIEW_ORIGIN=https://localhost:8792 \
     pnpm --filter @fukuemon/playground run build
   ```

4. 1 つ目のターミナルで、イメージの origin を起動する（`DIR` を手順 1 と同じ値にする）。

   ```sh
   pnpm --filter @fukuemon/runtime-images exec wrangler dev --env dev --port 8791 --inspector-port 9891 --local-protocol https \
     --https-key-path "$DIR/key.pem" --https-cert-path "$DIR/cert.pem" \
     --var ALLOWED_ORIGIN:http://localhost:5173
   ```

5. 2 つ目のターミナルで、プレビューの origin を起動する（`DIR` を手順 1 と同じ値にする）。  
   2 つの `wrangler dev` でデフォルトのインスペクタ用ポートが重なるため、`--inspector-port` は手順 4 と違う値にする。

   ```sh
   pnpm --filter @fukuemon/preview exec wrangler dev --env dev --port 8792 --inspector-port 9892 --local-protocol https \
     --https-key-path "$DIR/key.pem" --https-cert-path "$DIR/cert.pem" \
     --var TOOL_ORIGIN:http://localhost:5173
   ```

6. 3 つ目のターミナルで撮影する。配信は `playwright.screens.config.ts` が 5173 番ポートで起動する。

   ```sh
   DIR="$PWD/.ai-out/screens-https"
   spki=$(openssl x509 -in "$DIR/cert.pem" -pubkey -noout |
     openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64)
   PREVIEW_PORT=5173 SCREENS_BROWSER_CHANNEL=chromium SCREENS_CERT_SPKI="$spki" \
     pnpm --filter @fukuemon/playground run capture:screens
   ```

7. 7 画面の構成要素の表と照合する。

   ```sh
   node apps/playground/e2e/screens/check-elements.mts
   ```

出力先と、画像および表をコミットする手順は次のとおり。

- 画像をコミットしないときは、手順 6 に `SCREENS_SNAPSHOTS_DIR=<絶対パス>` を追加する。相対パスは撮影を実行するディレクトリから解決されるため、絶対パスで渡す。
- 画像と表をコミットするときは、`SCREENS_SNAPSHOTS_DIR` を指定せずに、次の順で実行する。
  1. 手順 6 のコマンドで撮影する。
  2. 手順 7 の `check-elements.mts` で表と照合する。この時点の表は前に生成したものなので、構成要素を追加または変更すると、`check-elements.mts` は差を出して終了コード 1 で終わる。差が意図した変更だけなら、表の生成に進む。
  3. `pnpm run build:screens:elements` で構成要素の表を生成する。
  4. 手順 6 のコマンドでもう一度撮影する。番号付きの画像（`.marked.png`）の番号は、生成した表から読むため。
  5. 手順 7 の `check-elements.mts` で表と照合し直し、差が無いことを確認する。
  6. `pnpm run build:screens:snapshots` で仕様書の `## 画面` を生成し直す。

`apps/playground` の撮影では、画面に表示されている `data-element` を `apps/playground/e2e/screens/captured-elements/<画面 ID>.json` に出力する。  
プレイグラウンドの 7 画面とも、構成要素の表は出力した JSON と `unrendered-elements.ts` から生成する。

- 撮る画面と状態は `apps/playground/e2e/screens/captured-states.ts` に並べる。撮影コードの状態とずれると、撮影が失敗する。
- 撮れない構成要素と親にしない構成要素は `apps/playground/e2e/screens/unrendered-elements.ts` に書く。撮れない構成要素は、未実装のものと撮る状態に出ないものを指す。
  - コードの目印の内側にある要素の行には、`parent` を書く。
- 出力した JSON（`captured-elements/`）はコミットする。CI は `check-elements.mts` を実行せず、`check:screens:elements` がコミットした JSON から表を組んで仕様書の表と照合する。撮る画面の一覧の確認も `check:screens:elements`（`apps/web/e2e/screens/screen-map.ts` の `main`）で動く。
- `check-elements.mts` は次の場合にも失敗する。判定は `packages/e2e/screens/captured-elements.ts` の `checkScreenList`・`buildCapturedScreen`・`compareWithTable` が行う。
  - 撮る画面の一覧（`captured-states.ts`）が空、または `docs/screens/playground/*.md` の画面と過不足や重複がある。
  - 撮れない構成要素の一覧（`unrendered-elements.ts`）に対象外の画面がある。
  - `captured-states.ts` の `markdown` のファイル名が画面 ID と違う。
  - ある状態で、表の要素 ID を持つ要素に `data-element` が無い。
  - 画面仕様書の表か、組み立てた構成要素に、同じ名前が重複している。

## Test Data and Login

公開静的サイトのためログイン機能はない。  
画面検証の定数と外部 URL スタブは `apps/web/e2e/tests/fixtures/` に集約する。  
プレイグラウンドは `playground.ts`・`stub-playground.ts`・`real-playground.ts` に置く。  
活動は `profile.ts`、庭の時刻は `garden-time.ts`、遅延は `delay-response.ts` に置く。

## Timeouts

project `chromium` は Playwright デフォルトの待ち時間を使い、固定の待ちは E2E lint で禁止する（`fixedWaitAllowedFiles` の 2 ファイルのみ例外）。  
プレイグラウンドの E2E では、DB の準備を待つ箇所だけ 20 秒まで待つ。  
定数は `apps/playground/e2e/tests/fixtures/timeouts.ts`、待機は `apps/playground/e2e/tests/specs/code/steps.ts` にある。  
DB の準備を待つ 2 件の spec（`accessibility.e2e.ts`、`save.e2e.ts`）は、段階ごとの時間を `[db-timing]` の行として標準出力に出す。  
記録には `apps/playground/e2e/tests/fixtures/database-timing.ts` の `recordDatabaseTiming` を使う。  
project `garden` のタイムアウト特例は [トップの庭の E2E](e2e-garden.md#実行と-swiftshader-の特例) にある。  
CI で E2E が失敗したときのテスト結果は、`.github/workflows/e2e.yml` がジョブごとの artifact（保持 7 日）として保存する。  
artifact の名前は `e2e-test-results-web`、`e2e-test-results-ui`、`e2e-test-results-playground` とする。  
各 artifact には、それぞれの `test-results/` の直下が入る。
