---
type: context
title: 層と置き場
description: apps/web と apps/playground の置き場、組み立ての場所、層の責務と参照してよい向き、役割の名前の形、fvsa-rule.mjs に渡す値と規則を外す置き場、共有の層へ移す基準
status: stable
governs:
  - apps/web/src/
  - apps/playground/src/
  - oxlint.config.ts
  - lint/
verified_commit: 31b12946
---

# 層と置き場

`apps/web/src` と `apps/playground/src` にコードを置く層と、層の間で参照してよい向きを定める。  
置く場所を決める手順は、スキル place-fvsa-code にある。  
各アプリのディレクトリと機能内の分け方は、[サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md) と [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md) にある。

## Roots

- `apps/web/src`: サイト（Astro）
- `apps/playground/src`: プレイグラウンド（Vite の React）

次のディレクトリは置き場に入れない。

- `packages/*`: ワークスペースのパッケージであり、2 つのアプリからはパッケージ名で import する。依存の向きは [コードベースの境界と依存規約](../codebase/boundaries.md#dependency-rules) にある。
  - `packages/go-runtime/go/` は単一 WASM の `package main` であり、TypeScript の層の対象にしない。
- `apps/web/src/content/`: 記事の原稿と、訪問者の実行環境で動かすサンプルコードを置く場所であり、アプリのコードではない。
- `apps/docs-site`、`infra/`、ルートの `scripts/`

`apps/web/src/styles/` の CSS は lint が読まないので、層に入れずに置く。

## Layers

2 つのアプリに、同じ 4 つの層と依存の向きを適用する。

| 層             | ディレクトリ       | 責務                                                                                                                                                                                    | 参照してよい層                                       |
| -------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| features       | `features/<機能>/` | 機能に固有の画面、処理、状態                                                                                                                                                            | infrastructure、domain、shared。別の機能は参照しない |
| infrastructure | `infrastructure/`  | DB と外部の呼び出し（データの取得、永続化、外部の API、外部のデータの変換）                                                                                                             | domain、shared                                       |
| domain         | `domain/`          | 業務の概念の型、不変条件、業務の計算、組み込みのサンプルの定義。I/O と React を持たない                                                                                                 | `shared/lib/`                                        |
| shared         | `shared/`          | 2 つ以上の機能か組み立ての場所が使う、業務の知識を持たない UI の部品、純粋な関数（`lib/`）、基盤の部品（`apps/playground` の `code-editor/`、`layout/`、`sql-console/`、`store/` など） | shared                                               |

コードを置く層は、使う機能の数でなく、コードの種類で決める。

- DB と外部の呼び出しは、使う機能が 1 つでも `infrastructure/` に置く。
- 業務の概念の型、不変条件、業務の計算、組み込みのサンプルの定義で、I/O を持たないものは、使う機能が 1 つでも `domain/` に置く。
- それ以外と、置く層を迷うコードは、その機能のディレクトリに置く。

アプリごとの機能は次のとおり。

| 置き場                | 機能                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src`        | `articles`、`playground-catalog`、`og-image`、`ink-gate`、`garden-scene`、`garden-stage`、`profile`、`site-settings` |
| `apps/playground/src` | `node-workspace`、`sql-workspace`、`licenses`                                                                        |

- 機能の配下は 1 段までにし、子から親の直下と兄弟の子を参照しない。`features/ide/` は下の表の層に従う。
- 型だけの import も、層の向きで判定する。
- `?worker&url` や `?raw` の接尾辞を付けた import も、ほかの import と同じく、参照先のディレクトリで判定する。

`apps/playground/src/features/ide/` の配下に置くコードへ適用する層として、`oxlint.config.ts` には次の層を設定している。

| 層            | ディレクトリ           | 参照してよい層                                                          |
| ------------- | ---------------------- | ----------------------------------------------------------------------- |
| `ide-layout`  | `features/ide/layout`  | `ide`、`ide-state`、`ide-session`、`infrastructure`、`domain`、`shared` |
| `ide`         | `features/ide`         | `ide-state`、`ide-session`、`infrastructure`、`domain`、`shared`        |
| `ide-state`   | `features/ide/state`   | `ide-session`、`infrastructure`、`domain`、`shared`                     |
| `ide-session` | `features/ide/session` | `infrastructure`、`domain`、`shared`                                    |

- `ide` は `slices: true` を持ち、直下に置く各ペインのディレクトリをスライスとして扱う。
- `ide` のスライスどうしは参照せず、`features/ide/` の直下にはファイルを置かない。
- `ide-layout`、`ide-state`、`ide-session` は `slices` を持たない層のため、ディレクトリの深さと内部の import の向きは `shared/` と同じく lint が検査しない。

## Composition Root

組み立ての場所は層の外に位置し、各層を参照してよいが、どの層からも参照されない。  
2 つの機能を並べるのは、組み立ての場所だけである。

| 置き場                | 組み立ての場所                            | 置くもの                                                                          |
| --------------------- | ----------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/web/src`        | `pages/`、`layouts/`、`content.config.ts` | URL ごとのページ、ページの外枠、collection の定義                                 |
| `apps/web`            | `astro.config.ts`                         | Astro の設定。rehype のプラグインとビルドの処理を結ぶ                             |
| `apps/playground/src` | `app/`                                    | 起動のエントリーポイント、`runtimes` の読み取りと画面の切り替え、機能を並べる配置 |

- `astro.config.ts` は `apps/web/src` の外にあり、`fvsa-rule.mjs` は検査しない。`shared/` と機能のビルド時のモジュールを import してよく、どの層からも import しない。
- `pages/` と `layouts/` には、業務の処理を置かない。データの取得は infrastructure に、計算は domain と機能に置き、ページはそれらを呼び出して並べる。

## Role Files

役割ファイルには、規則のデフォルトの 4 つの名前の形に、`adapter` と `astro` を足した 6 つを採用する。  
機能の全ファイルに、この形のどれかを求める（`requireRoles: true`）。

| 役割      | 名前の形                                 | 参照しないもの                                             |
| --------- | ---------------------------------------- | ---------------------------------------------------------- |
| logic     | `*.logic.ts`                             | React、infrastructure の層、view、container、hook、adapter |
| view      | `*.view.tsx`                             | infrastructure の層、container、hook                       |
| hook      | `use[A-Z]*.ts`（例: `useLayoutMode.ts`） | view、container                                            |
| container | `*.container.tsx`                        | 禁止しない                                                 |
| adapter   | `*.adapter.ts`                           | React、view、container、hook                               |
| astro     | `*.astro`                                | 禁止しない                                                 |

- 表の「参照しないもの」は値の import に当て、型だけの import はどの役割でも許す。層の向きは、型だけの import にも当てる。
- adapter は、`infrastructure/` の関数を呼ぶ順序、DOM、タイマー、ファイルの読み書きのように、副作用を持つ手順を置く。logic は、値を引数で受け取る計算と分岐だけを置く。
  - データの取得と永続化は `infrastructure/` に置く。既に `features/` にあるコードの移し方は [Promotion](#promotion) にある。
- `.astro` は、1 つのファイルで表示と、`infrastructure/` から値を読む処理を持つ。
- 既存の `use` で始まる hook のファイルは、この hook の形に該当する。
- 組み立ての場所から、機能の view を直接 import しない。
  組み立ての場所が読む表示だけの部品は、container の形にする。
- ファイル名は、コンポーネントの `.tsx` を PascalCase、hook を camelCase、それ以外の `.ts` を kebab-case にする。

## Lint Rule Options

- 規則は `lint/fvsa-rule.mjs` に置き、`lint/oxlint-plugin.mjs` が `fvsa` という名前の plugin としてまとめる。これを `oxlint.config.ts` の `jsPlugins` で読み込む。
- `pnpm run lint` で動作し、`pnpm run check` と CI の `Check` が実行する。
- `fvsa/layer-dependencies` と `fvsa/role-files` に渡す値は次のとおり。

  | option            | 値                                                                                                                                                                                                                      |
  | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `roots`           | `apps/web/src`、`apps/playground/src`。別のアプリの置き場への相対 import を防ぐため、どちらのアプリにも両方を渡す                                                                                                       |
  | `aliases`         | `~/` を `apps/web/src/` に割り当てる                                                                                                                                                                                    |
  | `compositionRoot` | アプリごとの override で、Composition Root セクションに示した値を渡す                                                                                                                                                   |
  | `layers`          | `apps/web/src` の `fvsa/layer-dependencies` と両アプリの `fvsa/role-files` はデフォルト値を使う。`apps/playground/src` の `fvsa/layer-dependencies` には `PLAYGROUND_LAYERS` と `PLAYGROUND_SESSION_TEST_LAYERS` を渡す |
  | `requireRoles`    | `true`。テストのファイル、`index.ts`、`index.tsx` は形を求めない                                                                                                                                                        |
  | `roles`           | デフォルトの 4 つに、Role Files の `adapter` と `astro` を足す。`logic` は `adapter` も参照しない                                                                                                                       |

- `apps/playground/src` の `fvsa/layer-dependencies` にだけ、`PLAYGROUND_LAYERS` を渡す。`ide-layout`、`ide-state`、`ide-session`、`ide` を `DEFAULT_LAYERS` の前に足している。
  - `fvsa/role-files` に `PLAYGROUND_LAYERS` を渡さない。渡すと、`slices: true` でない `ide-layout`、`ide-state`、`ide-session` のファイルに役割のファイル名チェックが働かなくなるため。
- 次のパスに一致するテストファイルにだけ、`fvsa/layer-dependencies` の override で `PLAYGROUND_SESSION_TEST_LAYERS` を渡す設定にしている。`ide-session` の `allow` に `ide` と `ide-state` を足した値を使う。
  - `apps/playground/src/features/ide/session/launch/install-warning.adapter.test.ts`
  - `apps/playground/src/features/ide/session/launch/runtime-launch.adapter.test.tsx`
  - `apps/playground/src/features/ide/session/session.adapter.test.ts`

- 2 アプリの置き場の全体に規則を当てる。`apps/web/src/content/` だけは、規則を無効にする（`oxlint.config.ts` の `ARTICLE_SOURCES`）。

## Promotion

infrastructure と domain のコードは、使う機能が 1 つになっても機能へ戻さず、どこからも使われなくなったら消す。
shared の部品と、置く層を迷って機能に置いたコードは、2 つ目の機能が使うことになった時点で、種類の合う層へ移す。
`features/` にある DB と外部の呼び出し、業務の概念の型と計算は、そのコードを変えるときに `infrastructure/` と `domain/` へ移す。
機能を削除するか、共有の層の使い手が減ったら、スキル place-fvsa-code の `find-demotion-candidates.mts` に 2 つの置き場を `--root` で渡す。
候補のうち、shared の 1 つの機能だけが使うものは機能へ戻す。

- `shared/` のファイルのうち、`pages/`、`layouts/`、`astro.config.ts` だけが使うものは、スクリプトが「どこからも import されない」と出しても残す。スクリプトは `.astro` と `astro.config.ts` の import を読まない。
- `.astro` の import は、スクリプトの使い手に数えない。候補が出たら、`.astro` からの import を手で確認する。
