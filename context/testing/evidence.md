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
  - apps/docs-site/e2e/playwright.config.ts
  - apps/docs-site/e2e/playwright.capture.config.ts
verified_commit: 66ab2c5f
---

# エビデンス

テスト全体の方針は [テスト](../testing.md) に、pull request への動画添付とスレッド・本文更新の手順は [pull request へのエビデンス添付](evidence-pr.md) にある。

## Evidence Scope

- 機能の追加・改修および画面コード・画面仕様書・モック・デザイントークンを変更する pull request にエビデンスを付ける。
- 動きを伴わない表示や配色の変更は画面スクリーンショットだけで足りる。文書と設定だけの変更には付けない（基準はスキル `capture-evidence` にある）。

## Storage and Visibility

- 撮影と下書きの出力ルートは `agent-harness.json` の `evidence.dir` で決める。未設定時のデフォルトは `.ai-out/evidence`（pull request 下書きは `prs/<番号>/`）とする。
- 各アプリの撮影出力（Capture Tools の表の最後の列）と `.ai-out/` は、いずれも Git で追跡しない。
- リポジトリが public のため、pull request に添付した動画と静止画は誰でも閲覧できる。録画に写してよいのは story や検証用のダミーデータに限る。

## Capture Tools

録画、字幕、判定静止画、前後比較はスキル `capture-evidence` の仕組みを使う。  
スクリプトは `.agents/skills/capture-evidence/scripts/` の `collect.mts`・`compare.mts`・`contact-sheet.mts` を使う。

| 対象                                   | E2E 設定                                  | 撮影設定                                          | 字幕関数                                 | 見本 spec                                 | 撮影出力（Git 非追跡）               |
| -------------------------------------- | ----------------------------------------- | ------------------------------------------------- | ---------------------------------------- | ----------------------------------------- | ------------------------------------ |
| サイト（`apps/web`）                   | `apps/web/e2e/playwright.config.ts`       | `apps/web/e2e/playwright.capture.config.ts`       | `packages/e2e/tests/fixtures/caption.ts` | `apps/web/e2e/tests/specs/` 配下の各 spec | `apps/web/e2e/tests/evidence/`       |
| カタログ（`packages/ui`）              | `packages/ui/e2e/playwright.config.ts`    | `packages/ui/e2e/playwright.capture.config.ts`    | `packages/ui/e2e/fixtures/caption.ts`    | `packages/ui/e2e/specs/catalog.e2e.ts`    | `packages/ui/e2e/evidence/`          |
| ドキュメントサイト（`apps/docs-site`） | `apps/docs-site/e2e/playwright.config.ts` | `apps/docs-site/e2e/playwright.capture.config.ts` | `packages/e2e/tests/fixtures/caption.ts` | 受け入れの spec                           | `apps/docs-site/e2e/tests/evidence/` |

- 撮影コマンドは、サイトが `pnpm --filter @fukuemon/web capture`、カタログが `pnpm --filter @fukuemon/ui capture`（どちらも project `chromium`）を使う。
- 受け入れの spec は `capture:acceptance`（project `acceptance`）で撮影する。ドキュメントサイトは受け入れの spec だけを持つ。
- 録画サイズと viewport は `1600x900` にそろえる。
  - Playwright は project の `use` を config の `use` より優先し、`devices["Desktop Chrome"]` の `1280x720` を適用する。そのため撮影設定側で各 project の `use` に `viewport` を明示しないと、動画の左上に 8 割の大きさで描画され余白が出る。
- カタログの spec は story 画面（`iframe.html?id=<story の id>&viewMode=story`）を開く。
- カタログのテーマ切替は `page.emulateMedia({ colorScheme: "dark" })` でブラウザ配色設定を変えて行う。
  - デフォルトテーマ「OS の設定」は `data-theme="system"` のまま配色設定に合うトークン値で描画する。Storybook の URL パラメータ `&globals=theme:<名前>` は英数字・空白・`_`・`-` しか受け付けず、日本語テーマ名（`ダーク` 等）を指定できない。
- pull request の動作確認 spec は、下書き配置先のディレクトリを環境変数 `SPECS_DIR` に渡して実行する（`packages/ui/e2e/playwright.config.ts`）。`testMatch` が `**/*.e2e.ts` のため、spec 名は `*.e2e.ts` にする。

## Capture Environment

- カタログは `packages/ui/e2e/playwright.config.ts` が Storybook を静的にビルドし、`vp preview` でポート 6126 へ配信してから実行する。
- サイトはビルド済みの `apps/web/dist/` を `astro preview` で空きポート（または `PREVIEW_PORT`）へ配信してから実行する。
- ドキュメントサイトは、ビルドした `apps/docs-site/dist/` を `wrangler dev --local` で空きポートへ配信してから実行する。ビルドは撮影前に `pnpm --filter @fukuemon/docs-site run build` で行う。
  - `dist/_headers` のヘッダが返るため、`/catalog/` を iframe で開くための `frame-ancestors 'self'` も本番と同じになる。
- いずれも環境変数 `BASE_URL` を渡すと配信を立てずにその URL を撮影する。改修前と比較するときは別 worktree でビルドして別ポートで配信し、`BASE_URL` と `VARIANT=改修前` を渡して撮影する。

## Login and Test Data

サイトとカタログのいずれも認証機能を持たないため、ログイン用の setup project は置かない。  
カタログ撮影には story のダミーデータを、サイト撮影にはビルド済みの公開記事と `apps/web/e2e/tests/fixtures/` のスタブを使う。

## Attachment

pull request への動画添付、スレッド作成、本文更新、撮り直し、確認コマンドは [pull request へのエビデンス添付](evidence-pr.md) にある。

## Verification Scenarios

- 検証の設計とシナリオは `docs/verification/<要求の Issue の番号>/index.md` に置き、`docs/verification/.nav.yml` に要求ごとに並べる。
  - 「前提」「もし」「かつ」「ならば」の文、シナリオの番号と名前、spec のパス、撮影のための操作、実施の結果の表を持つ。
  - シナリオを修正するときは、この文書を修正し、spec の字幕も同じ文に修正する。
- 受け入れの spec は、シナリオで最初に開くアプリの `<テストのディレクトリ>/specs/acceptance/<要求の Issue の番号>/<アクター>-<観点>.e2e.ts` に置く。
  - テストのディレクトリは、サイトが `apps/web/e2e/tests`、カタログが `packages/ui/e2e`、ドキュメントサイトが `apps/docs-site/e2e/tests` とする。
  - カタログの E2E の config は、project `chromium` で `acceptance/` を除き、project `acceptance` だけが受け入れの spec を実行する。`pnpm --filter @fukuemon/ui e2e` と CI の E2E は受け入れの spec を実行しない。
  - 値とセレクタのファイルを追加すると、spec を削除するときに使われないファイルが残る。追加するのは、E2E の lint が spec に直接書くことを禁じるセレクタ（testid の無い要素を指す `selectors/` のファイル）だけにする。
- 撮影コマンドは、撮影設定の config に `--project acceptance --workers=1` を渡す。撮影後に `collect.mts` でエビデンスをまとめる。

  ```sh
  pnpm --filter <アプリ> run capture:acceptance
  node .agents/skills/capture-evidence/scripts/collect.mts <撮影出力>/.playwright/<VARIANT>.json <撮影出力>
  ```

- エビデンスのフォルダ名は、テストの名前 `S<番号> <シナリオ名>` から作る。ファイル名はスキル `run-verification-scenarios` に従う。
- 格納先は検証の pull request の会話コメントとし、添付方法は [pull request へのエビデンス添付](evidence-pr.md) に従う。HTML report はアップロードしない。
- 実施の結果（担当者、実施日、OK か NG か）は、検証設計の文書の「実施の結果」の表に人が書く。
- 要求の Issue を閉じた後に、2 つの pull request で受け入れの spec を削除する。検証設計の文書は残す。
  1. `specs/acceptance/<要求の Issue の番号>/` だけを削除する。テストファイルだけの差分のため、`check:weakened-verification` を通る。
  2. spec を削除して使われなくなった `selectors/` のファイルを削除する。同じ pull request で削除すると、テスト以外のファイルを変える差分になり、`check:weakened-verification` が spec の削除を失敗にする。
