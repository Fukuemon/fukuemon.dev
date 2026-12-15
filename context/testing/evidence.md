---
type: context
title: エビデンス
description: エビデンスを付ける範囲、agent-harness.json の保存先と公開範囲、capture-evidence による撮影ツール・環境、ログインとテストデータ
status: stable
governs:
  - agent-harness.json
  - apps/web/e2e/playwright.capture.config.ts
  - packages/ui/e2e/playwright.config.ts
  - packages/ui/e2e/playwright.capture.config.ts
  - packages/e2e/config.ts
verified_commit: a41698a2
---

# エビデンス

テスト全体の方針は [テスト](../testing.md) に、pull request への動画添付とスレッド・本文更新の手順は [pull request へのエビデンス添付](evidence-pr.md) にある。

## Evidence Scope

- 機能の追加・改修および画面コード・画面仕様書・モック・デザイントークンを変える pull request にエビデンスを付ける。
- 動きを伴わない表示や配色の変更は画面スクリーンショットだけで足りる。文書と設定だけの変更には付けない（基準はスキル `capture-evidence` にある）。

## Storage and Visibility

- 撮影と下書きの出力ルートは `agent-harness.json` の `evidence.dir` で決める。未設定時のデフォルトは `.ai-out/evidence`（pull request 下書きは `prs/<番号>/`）とする。
- 各アプリの撮影出力（`apps/web/e2e/tests/evidence/`、`packages/ui/e2e/evidence/`）と `.ai-out/` はいずれも Git で追跡しない。
- リポジトリが public のため、pull request に添付した動画と静止画は誰でも閲覧できる。録画に写してよいのは story や検証用のダミーデータに限る。

## Capture Tools

録画、字幕、判定静止画、前後比較はスキル `capture-evidence` の仕組みを使う。  
スクリプトは `.agents/skills/capture-evidence/scripts/` の `collect.mts`・`compare.mts`・`contact-sheet.mts` である。

| 対象                      | E2E 設定                               | 撮影設定                                       | 字幕関数                                 | 見本 spec                                 | 撮影出力（Git 非追跡）         |
| ------------------------- | -------------------------------------- | ---------------------------------------------- | ---------------------------------------- | ----------------------------------------- | ------------------------------ |
| サイト（`apps/web`）      | `apps/web/e2e/playwright.config.ts`    | `apps/web/e2e/playwright.capture.config.ts`    | `packages/e2e/tests/fixtures/caption.ts` | `apps/web/e2e/tests/specs/` 配下の各 spec | `apps/web/e2e/tests/evidence/` |
| カタログ（`packages/ui`） | `packages/ui/e2e/playwright.config.ts` | `packages/ui/e2e/playwright.capture.config.ts` | `packages/ui/e2e/fixtures/caption.ts`    | `packages/ui/e2e/specs/catalog.e2e.ts`    | `packages/ui/e2e/evidence/`    |

- 撮影コマンドは、サイトが `pnpm --filter @fukuemon/web capture`、カタログが `pnpm --filter @fukuemon/ui capture`（どちらも project `chromium`）である。
- 録画サイズと viewport は `1600x900` にそろえる。
  - Playwright は project の `use` を config の `use` より優先し、`devices["Desktop Chrome"]` の `1280x720` を適用する。そのため撮影設定側で各 project の `use` に `viewport` を明示しないと、動画の左上に 8 割の大きさで描かれ余白が出る。
- カタログの spec は story 画面（`iframe.html?id=<story の id>&viewMode=story`）を開く。
- カタログのテーマ切替は `page.emulateMedia({ colorScheme: "dark" })` でブラウザ配色設定を変えて行う。
  - デフォルトテーマ「OS の設定」は `data-theme="system"` のまま配色設定に合うトークン値で描く。Storybook の URL パラメータ `&globals=theme:<名前>` は英数字・空白・`_`・`-` しか受け付けず、日本語テーマ名（`ダーク` 等）を指定できない。
- pull request の動作確認 spec は、下書き置き場のディレクトリを環境変数 `SPECS_DIR` に渡して実行する（`packages/ui/e2e/playwright.config.ts`）。`testMatch` が `**/*.e2e.ts` のため、spec 名は `*.e2e.ts` にする。

## Capture Environment

- カタログは `packages/ui/e2e/playwright.config.ts` が Storybook を静的にビルドし、`vp preview` でポート 6126 へ配信してから実行する。
- サイトはビルド済みの `apps/web/dist/` を `astro preview` で空きポート（または `PREVIEW_PORT`）へ配信してから実行する。
- どちらも環境変数 `BASE_URL` を渡すと配信を立てずにその URL を撮影する。改修前と比較するときは別 worktree でビルド・別ポート配信し、`BASE_URL` と `VARIANT=改修前` を渡して撮る。

## Login and Test Data

サイトとカタログのいずれも認証機能を持たないため、ログイン用の setup project は置かない。  
カタログ撮影には story のダミーデータを、サイト撮影にはビルド済みの公開記事と `apps/web/e2e/tests/fixtures/` のスタブを使う。

## Attachment

pull request への動画添付、スレッド作成、本文更新、撮り直し、確認コマンドは [pull request へのエビデンス添付](evidence-pr.md) にある。

## Verification Scenarios

現時点で継続運用する検証シナリオ一式は設けていない。  
検証シナリオを導入するときはスキル `write-verification-spec` と `run-verification-scenarios` に従い、シナリオと格納先の規約をこの節へ追記する。
