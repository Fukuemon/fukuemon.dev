---
type: context
title: Vite+ の取り決め
description: vite-plus の利用範囲、タスクキャッシュ、同梱ツールの扱い、packages/ui の Vitest バージョン固定と更新時の確認
status: stable
governs:
  - pnpm-workspace.yaml
  - apps/web/vite.config.ts
  - apps/web/package.json
  - apps/playground/package.json
  - packages/ui/package.json
  - packages/ui/vite.config.ts
verified_commit: 05e491d5
---

# Vite+ の取り決め

技術スタック全体の役割は [技術スタック](../tech-stack.md) にある。

## Scope

Vite+（`vite-plus`）は、次の 3 つだけに使う。  
撤退手順（Turborepo への切り替えを含む）は次の ADR にある。

- `apps/web` の build を `vp run` でキャッシュする。
- `apps/playground` の dev・build・preview を `vp` で実行する。
- `packages/ui` のテストを `vp test` で実行する。
- ADR: [Vite+ を、apps/web の build のキャッシュ、apps/playground の実行、packages/ui のテストに限って使う](../../docs/adr/vite-plus-scope.md)

`vp lint`、`vp fmt`、`vp check`、`vp install`、`vp env` は使わない。  
`vp test` は `packages/ui` だけが使う。

- Oxlint・Oxfmt と `packages/ui` 以外の Vitest は、`devDependencies` に宣言したバージョンを実行する（`vite-plus` 同梱版とは独立して更新する）。
- Node.js のバージョンは `mise.toml` が固定する。

## タスク設定とキャッシュ

- `apps/web` の build コマンドは `apps/web/vite.config.ts` の `run.tasks` に置き、`apps/web/package.json` の `build` は `vp run` で呼ぶだけにする。
  - 同じ名前のタスクを `run.tasks` と `package.json` の `scripts` の両方へ置けない。
  - `run.tasks` に追加するのは成果物を作るタスクだけにし、lint・typecheck・test は `scripts` から毎回実行してキャッシュしない。
- タスクの `cache.input` からタスク自身が書き出すファイル（`.astro/**`、`dist/**`）を外す。外さないと 2 回目もキャッシュが当たらない。
- タスクの `cache.output` には成果物ディレクトリ（`dist/**`）を明示する。
  - `astro build` では自動記録が `dist/_astro/` を対象に含めないため。
- タスクへ渡す環境変数（`PUBLIC_SITE_ORIGIN`、`PUBLIC_PLAYGROUND_ORIGIN`）は `cache.env` に列挙する。
- Astro の dev と build は Astro CLI が担う。`vp dev` と `vp build` で置き換えない。
- `apps/playground` の dev・build・preview は `vp dev`・`vp build`・`vp preview` で実行する。
  - `pnpm-workspace.yaml` の catalog の `vite` は `@voidzero-dev/vite-plus-core` であり `vite` コマンドを持たないため、`vite build` と書くと他依存の別バージョンが動く。
- `vp` は各 package の `devDependencies` の `vite-plus` を使い、global CLI と `voidzero-dev/setup-vp` は不要。
  - global の `vp` が無い環境では、`vp run` は `PATH` にある pnpm を使う。
- キャッシュは `node_modules/.vite/task-cache` にあり、削除するときは `pnpm --filter @fukuemon/web exec vp cache clean` を実行する。
- CI はタスクキャッシュを run をまたいで持ち越さない。
  - 同じ run の中では、ルートの `pnpm run build` と `pnpm --filter @fukuemon/web run build` が `build:site` のキャッシュを共有する。`cache.env` に列挙した環境変数を含む入力が一致したときにキャッシュが当たる。

## Vitest のバージョン管理と更新時の確認

- `vp test` を使わずに vitest を使う package は、自身の `devDependencies` に `vitest` を宣言する。
  - 宣言しないと `@vitest/coverage-v8` が `vite-plus` 依存の vitest に解決され、`test:cov` が失敗する。
- `packages/ui` は `vite-plus` 同梱の vitest と同じバージョンを `devDependencies` に宣言して peer を固定する。
  - 宣言しないと `@vitest/browser-playwright` と `@testing-library/jest-dom` の peer が別バージョンに解決され、`vite.config.ts` の型チェックが失敗する。
  - `vite-plus` を更新するときは `packages/ui/package.json` の `vitest` と `@vitest/browser-playwright` も同梱バージョンに合わせる。
- `vite-plus` と `@voidzero-dev/vite-plus-core` はバージョン番号が異なる。`pnpm-workspace.yaml` の catalog の `vite` には、`npm view vite-plus@<バージョン> dependencies.vite` が返す値を書く。

`vite-plus` か Astro を更新するとき、または `apps/web/vite.config.ts` のタスクを変更するときは、build キャッシュを次の 4 点で確認する。  
どれかを満たさなければキャッシュを無効にするか、Turborepo へ切り替える。

1. `apps/web/src/` のファイルを 1 つ変更して `pnpm --filter @fukuemon/web run build` を実行し、キャッシュが外れることを確認する。
2. `packages/ui/src/tokens/` のトークンを変更して実行し、キャッシュが外れることを確認する。
3. 何も変更せずに 2 回目を実行し、キャッシュが当たることを確認する。
4. `apps/web/dist/` を削除して実行し、`dist/` のファイル一覧がキャッシュなしの build 後と一致することを確認する。
