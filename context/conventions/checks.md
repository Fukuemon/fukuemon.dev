---
type: context
title: 共有設定とチェックの規約
description: 共有設定の置き場、チェックの実行点、既存シェルスクリプトの位置付け、自動チェックの除外と抑制理由
status: stable
governs:
  - package.json
  - lefthook.yml
  - oxlint.config.ts
  - .oxfmtrc.jsonc
  - packages/config/
  - scripts/tsconfig.json
verified_commit: 0212027b
---

# 共有設定とチェックの規約

コードと文書の全体方針は [コードと文書の規約](../conventions.md) にある。

## Shared Configuration

設定を package ごとに複製せず、次の置き場と参照方法にそろえる。

| 設定              | 置き場                                       | 参照の仕方                                                  |
| ----------------- | -------------------------------------------- | ----------------------------------------------------------- |
| tsconfig          | `@fukuemon/config` の `./tsconfig/base.json` | 各 package が `extends` する                                |
| Astro の tsconfig | `apps/web/tsconfig.json`                     | `base.json`、`astro/tsconfigs/strict` の順に `extends` する |
| lint と依存規約   | ルートの `oxlint.config.ts`                  | ルートからリポジトリ全体に 1 回掛ける                       |
| 未使用の検出      | ルートの `package.json` の `knip`            | ルートから 1 回掛ける                                       |
| format            | ルートの `.oxfmtrc.jsonc`                    | ルートからリポジトリ全体に 1 回掛ける                       |
| vitest            | 各 package の `vitest.config.ts`             | 対象の列挙が package ごとに違うので共有しない               |

- `no-restricted-imports` の依存規約はルートの `oxlint.config.ts` だけに置く。
- `fvsa` の層と依存の向きは、スキル setup-fvsa-lint からコピーした `lint/fvsa-rule.mjs` を `jsPlugins` で読み込んで検査する。置き場と渡す値は [層と置き場](../codebase/fvsa.md#lint-rule-options) にある。
  - コピーした `lint/fvsa-rule.mjs` と `lint/oxlint-plugin.mjs` の 2 ファイルは、Oxfmt で整形し、先頭の説明を文書コメントの形にした。配布元との差はこの 2 つだけであり、規則を取り込み直すときは、配布元を同じ形にしてから比べる。
- package ごとに変わるコマンドは各 package の `package.json` に置き、ルートは `pnpm -r` で束ねる。例外の `apps/web` の build は [Vite+ の取り決め](../tech-stack/vite-plus.md) にある。
- ルートの script へ引数を渡すときに `--` を挟まない。pnpm が `--` を取り除かず渡すため、`pnpm run infra:init -- -input=false` は引数過多で失敗する。

## チェックの実行点とツールに合わせる書き方

- `pnpm run check` が品質チェックをつなぎ、CI も `check` を実行する（順序はルート `package.json` の `check` にある）。`vp run` のキャッシュを使うのは build だけで、ほかは毎回実行する。
- `pnpm run lint` は、`apps/web` の `astro sync` を実行してから Oxlint を実行する。
  - `typescript/no-unsafe-*` は、`astro:content` と `import.meta.env` の型を参照する。型は Git で追跡しない `apps/web/.astro/` に生成され、無いと lint が失敗する。
- pre-commit（`lefthook.yml`）は保護ブランチ検査、Oxfmt、`*.module.css` の `check:css-modules`、textlint だけを実行する。lint・typecheck・test は `pnpm run check` と CI が担う。`.astro` の制約は [記事と .astro の規約](articles.md#astro-の命名と制約) にある。
- `oxlint.config.ts` の `overrides` は同じ規則名を後勝ちで上書きして合流しないため、各 entry がそのファイル群に要る禁止をすべて持つ。entry を足したら違反ファイルを置いて `pnpm run lint` の失敗を確認する。
- 配色チェックは `pnpm run check:contrast` がライト・OS ダーク・Storybook ダークの 3 条件で実行し、色に解決できないトークンと存在しない `--root` ブロックを失敗にする。
  - JSON から生成した `--app-color-…` を、同じ 3 条件で読む。ダークの値は `app.gen.css` の `--app-dark-…` と `app-dark.css` の割り当てである。
  - `app-dark.css` の 2 つのダークブロックそれぞれで、`--app-dark-…` の全てを同じ名前の `--app-…` に割り当てているかも先に見る。`build-tokens-css.mts` が `:root` 以外のブロックを作らないためである。
- CSS Modules の原則は `pnpm run check:css-modules`（`scripts/check-css-modules.mts`）が stylelint で検査する。
  - 対象は `packages/ui/src`、`apps/web/src`、`apps/playground/src` の `*.module.css` である。
  - 対象が 0 件のときは終了コード 2 で止まる（`allowEmptyInput` は `false`）。検査が何も見ないまま通るのを防ぐためである。
- ルートの `scripts/*.mts` は、`pnpm run typecheck:scripts`（`scripts/tsconfig.json`）が型を検査する。`pnpm run typecheck` が最初に実行し、`pnpm run check` と CI の `Check` に含まれる。
- トークンの生成物は `pnpm run check:tokens` が、コードのテーマ（`code-theme.gen.json`）と、JSON から生成した `app.gen.css` の再生成差分を見る。
- 画面仕様書（`docs/screens/`）は `pnpm run check:screens` と `pnpm run check:screens:snapshots` で点検する。テンプレート差分は `copy-screen-templates.mts --diff` で確認する（手順は [CONTRIBUTING.md](../../CONTRIBUTING.md#editing-documents) にある）。
- チェックが実行されなかったことを通過とみなさない。未導入のチェックもここに残し、外部バイナリに頼るチェックはバイナリ不在を失敗にする。

## 既存シェルスクリプトの位置付け

新規の検査スクリプトは Node.js の `.mts` で書く。  
外部 CLI（`terraform`、`gh`）の呼び出しや軽量な行検査を行う既存の `.sh` 6 件はそのまま維持する。

- `apps/docs-site/scripts/check-closed-urls.sh`: ドキュメントサイトの `workers.dev`・preview URL 閉鎖と `noindex` を確認する。実行コマンドは `pnpm run check:closed-urls`。
- `scripts/check-closed-workers-dev.sh`: `wrangler.jsonc` の `workers_dev` と `preview_urls` が `false` であることを確認する。実行コマンドは `pnpm run check:closed-workers-dev`。
  - 対象は `apps/web`、`apps/playground`、`apps/shell`、`apps/preview` である。
  - 各 `package.json` の `deploy` と `deploy:dev` が固定の引数のままであることも確認する。`apps/shell` は `--experimental-provision=false` を含めて固定する。
- `scripts/check-contrast-themes.sh`: `scripts/check-contrast.mts` を、ライト・OS ダーク・Storybook ダークの 3 条件で実行する。JSON から生成したトークン（`--app-color-…`）を読む。実行コマンドは `pnpm run check:contrast`。
- `scripts/check-infra.sh`: `infra/` の `terraform fmt -check` と `terraform validate` を実行する（`pnpm run infra:check`）。
- `scripts/check-specs-residue.sh`: 閉じた Issue に残った `specs/` を検出する（`Spec residue check` ワークフロー）。
- `scripts/check-worker-name.sh`: `wrangler.jsonc` と `infra/cloudflare/vars.tf` の Worker 名の一致を確認する。`apps/shell/wrangler.jsonc` の `bucket_name` と `infra/bootstrap/vars.tf` の `default` の一致も確認する（`pnpm run check:worker-name`）。

Git フックの `hooks/commit-msg/check_ticket_number.sh` は `lefthook.yml` の `commit-msg` から呼ぶコミットメッセージ補助スクリプトである。

## Check Exclusions

除外を足すときは設定ファイルのコメントだけに留めず、理由をここに書く。色の値チェック（`check:raw-values`）の除外理由は [スタイリングの規約](styling.md#designmd-と-checkraw-values-の除外理由) にある。

- knip の `ignoreBinaries`（`terraform`、`similarity-ts`、`go`、`uv`）: pnpm 外で入れるバイナリであるため。
- knip の `ignoreDependencies`（textlint 規則群）: `.textlintrc.json` が名前で読み込み import されないため。
- knip の `ignoreDependencies`（`@fontsource/*` の `biz-udgothic`、`noto-sans-mono`、`zen-old-mincho`）: フォントの CSS が読むため。
  - `packages/ui/src/tokens/fonts.css` が CSS の `@import` で読み、knip が CSS をたどらないためである。
- knip の `ignoreDependencies`（`stylelint-declaration-strict-value`）: `scripts/stylelint.config.mjs` が `plugins` に名前で渡すため。
- knip の `ignore`: 次の 4 パスを外す。
  - `apps/web/src/content/articles/**/playground/**`、`docs/screens/**`、`docs/stylesheets/**`、`docs/javascripts/**`。実行環境初期ファイルやドキュメントサイト・モック HTML が読む資産であり、コードから import されないため。
- knip の `ignoreIssues`: `packages/ui/.storybook/screens-panel/` と `packages/ui/.storybook/playwright/` の未使用の export と型を外す。
  - `write-screen-spec` から写した仕様パネルのファイルで、配布元のテストと撮影のヘルパーのための export を残すため。
  - 写した 7 ファイルのうち 3 ファイルは配布元と異なる。`behavior-editor.tsx` の差の行の鍵（`withOccurrenceKeys`）と `manager.tsx` の Story の切り替えの消し方は Oxlint の規則に合わせた。`manager.tsx` は、読み込んだ `panel.json` の形も確認する。`preview.ts` は `Decorator` の型を `@storybook/react-vite` から読む。
- knip の `ignoreIssues`: `lint/fvsa-rule.mjs` の未使用の export と、JSDoc の型だけで参照する `eslint` を外す。配布元のテストが参照する export を残しつつ、Oxlint では `eslint` を導入せずに規則を動かすため。
- Oxlint の `fvsa/*` の規則は、`oxlint.config.ts` の `ARTICLE_SOURCES`（`apps/web/src/content/`）でだけ無効にする。記事の原稿と、訪問者の実行環境で動かすサンプルコードであり、アプリの層に含まれないため。
- Oxfmt の `ignorePatterns`（`.oxfmtrc.jsonc`）は次の 4 系統を外す。
  - apm 配置ファイル: 次回 `apm install` で差分が出る。
  - トークン生成物（`packages/ui/src/tokens/*.gen.*` と、`docs/stylesheets/` の `app.gen.css` と `app-dark.css` のシンボリックリンク）: 生成の `--check` と食い違う。
  - モック HTML（`docs/screens/*/mocks/*.html`）: 旧形式の画面仕様書を削除するまで、モック表示用に一時維持している。
  - `wasm_exec.js`: Go 本体の写しと比較する。
  - `write-screen-spec` と `docs-site` からコピーした規約・テンプレート・スクリプト: 更新時の差分が読めなくなる。`docs/screens/_common/` は旧形式の画面仕様書を削除するまでモック表示用に一時維持する。
- `packages/e2e/lint/tsconfig.json` は `noUncheckedIndexedAccess` を外す。
  - `lint/` はスキル setup-e2e-lint の写しで、`find-duplicate-mocks.ts` が添字参照の値をそのまま使う。直すと、取り込み直すときの差分が増えるためである。
  - ほかの厳格フラグは当て、`toSorted` を使うので `lib` を `ES2023` にする。
- 画面仕様書（`docs/screens/`）の textlint: 「」内の丁寧体 UI 文言が常体本文と混在判定される。`.textlintignore` で外し、`.textlintrc.screens.json`（`textlint-filter-rule-allowlist` で「」内を除外）で別実行する。
  - 「」の中は文体のほか、`prh` と `ai-words-ja` の点検からも外れる。ルートの規則か `allows` を変えたら画面仕様書用設定もそろえる。
- textlint の `ai-words-ja` の `allows` に `門` を許可: トップの庭の腕木門を指す実体語であり、[apps/web の sumi-gate-and-garden](../../apps/web/adr/sumi-gate-and-garden.md) と PRD に使うため。比喩の `門` はレビューで防ぐ。
- react-doctor: `--scope changed` で基点ブランチとの差分だけを見る。既存指摘が残っているため新規増加分だけを止める。
  - `react-doctor rules disable` は設定ファイルを書き換えるが理由を残さないため、Design System と衝突して無効化した規則は下の表に記録する。
- Oxlint の型の書き方の規則は、当てる範囲が 2 通りある（`oxlint.config.ts`）。
  - `typescript/no-unsafe-*` の 5 規則（`argument`、`assignment`、`call`、`member-access`、`return`）は、`.ts`、`.mts`、`.tsx`、`.astro` にだけ当てる。
    JavaScript のファイルは型注釈を持たず、`JSON.parse` や型の無い引数が `any` になる。直すには JSDoc の型を足すしかないためである。
  - ほかの 6 規則は、JavaScript を含む全ファイルに当てる。
    6 規則は `oxlint.config.ts` の `TYPE_STYLE_RULES` にあり、`consistent-type-assertions` は `assertionStyle: "never"` にする。
    記事のサンプル（`apps/web/src/content/articles/**/playground/**`）だけを外す。読者が読み、訪問者の実行環境で動かすコードを、記事の説明に合わせて短く書くためである。
  - `no-floating-promises` は、`node:test` の `describe`、`it`、`test` の呼び出しを許す。返る Promise はテストランナーが待つ。
- Oxlint の `packages/ui/.storybook/**` は `react/rules-of-hooks` と `react/exhaustive-deps` を無効にする。
  - decorator 内の `useEffect` は `storybook/preview-api` の hook であり、小文字名のため React の規則が誤検出する。
- Oxlint の `react/no-array-index-key` は 3 か所を行抑制する。
  - 対象は `HttpExchangeDetail.tsx` のヘッダ行、`ToolPane/fixtures.tsx` のコード行、`ConsoleEntryList/EntryRow.tsx` の引数並びである。同値が並び描画後に順序が変わらない。
- Oxlint の `jsx-a11y`（全規則エラー、次の 3 種類のみ理由付き抑制）:
  - `no-noninteractive-tabindex`: キーボードスクロール用 `tabIndex={0}`（WCAG 2.1.1）。`role="region"`・`log` は設定の `roles` で許可する。`role` なしの `section`（`Table`、`ResultView`）、`SplitPane` story の `ol`、ロービング tabindex を使う `ConsoleEntryList` の `li` は行ごとに抑制する。
  - `prefer-tag-over-role`: `pre` の `role="region"`（構造を変えると見た目が変わる）、`SplitPane` の `role="separator"`（`hr` は子を持てない）。`SearchBox` の `combobox`/`listbox`/`option`（APG Combobox）も同様。
  - `click-events-have-key-events`・`no-noninteractive-element-interactions`: `Dialog` 背景と `FileDrawer` 外面のクリック（代替は Esc と閉じるボタン）。`ConsoleEntryList` の `li` の矢印キー操作も対象。
- Oxlint の `import/default` は 2 か所を行抑制する。
  - 対象は `apps/web/src/pages/index.astro` の `?worker&url` と `packages/runtime-bridge/src/index.ts` の `?bundle` である。
  - Vite と独自 plugin が default で文字列を返すが、Oxlint が接尾辞を解決できない。
- Oxlint の `typescript/triple-slash-reference` は `packages/runtime-bridge/src/index.ts` の 1 行だけを抑制する。`?bundle` の型宣言を `apps/playground` の tsc に読ませるため。
- Oxlint の `typescript/unbound-method`（`packages/node-runtime/src/guest/*.cjs`）: preload で Node 関数をラップして `this` 指定で呼ぶ箇所が対象。`console-value.cjs` で組み込み getter を `call` する箇所も抑制する。

| react-doctor 無効化規則 | 理由 |
| ----------------------- | ---- |
| （まだない）            |      |
