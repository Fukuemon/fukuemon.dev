---
type: context
title: 層と置き場
description: apps/web と apps/playground の置き場、組み立ての場所、層の責務と参照してよい向き、役割の名前の形、fvsa-rule.mjs に渡す値と段階指定、共有の層へ移す基準
status: draft
governs:
  - apps/web/src/
  - apps/playground/src/
  - oxlint.config.ts
  - lint/
verified_commit: 512cf5af
---

# 層と置き場

`apps/web/src` と `apps/playground/src` にコードを置く層と、層の間で参照してよい向きを定める。  
置く場所を決める手順は、スキル place-fvsa-code にある。  
各アプリのディレクトリと機能内の分け方は、[サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md) と [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md) にある。

## Roots

- `apps/web/src`: サイト（Astro）
- `apps/playground/src`: プレイグラウンド（Vite の React）

次のディレクトリは置き場に入れない。

- `packages/*`: ワークスペースのパッケージであり、2 つのアプリからはパッケージ名で import する。依存の向きは [コードベースの境界と依存規約](boundaries.md#dependency-rules) にある。
- `apps/web/src/content/`: 記事の原稿と、訪問者の実行環境で動かすサンプルコードを置く場所であり、アプリのコードではない。
- `apps/docs-site`、`infra/`、ルートの `scripts/`

`apps/web/src/styles/` の CSS は lint が読まないので、層に入れずに置く。

## Layers

2 つのアプリに、同じ 4 つの層と依存の向きを適用する。

| 層       | ディレクトリ       | 責務                                                                                                                                                                                    | 参照してよい層                             |
| -------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| features | `features/<機能>/` | 機能に固有の画面、処理、状態、データの取得                                                                                                                                              | data、domain、shared。別の機能は参照しない |
| data     | `data/`            | 2 つ以上の機能が使うデータの取得、永続化、外部のデータの変換                                                                                                                            | domain、shared                             |
| domain   | `domain/`          | 2 つ以上の機能が使う型、不変条件、業務の計算。I/O と React を持たない                                                                                                                   | `shared/lib/`                              |
| shared   | `shared/`          | 2 つ以上の機能か組み立ての場所が使う、業務の知識を持たない UI の部品、純粋な関数（`lib/`）、基盤の部品（`apps/playground` の `code-editor/`、`layout/`、`sql-console/`、`store/` など） | shared                                     |

アプリごとの機能は次のとおり。

| 置き場                | 機能                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src`        | `articles`、`playground-catalog`、`og-image`、`ink-gate`、`garden-scene`、`garden-stage`、`profile`、`site-settings` |
| `apps/playground/src` | `node-workspace`、`sql-workspace`                                                                                    |

- 機能の配下は 1 段までにし、子から親の直下と兄弟の子を参照しない。
- 型だけの import も、層の向きで判定する。
- `?worker&url` や `?raw` の接尾辞を付けた import も、ほかの import と同じく、参照先のディレクトリで判定する。

## Composition Root

組み立ての場所は層の外に位置し、各層を参照してよいが、どの層からも参照されない。  
2 つの機能を並べるのは、組み立ての場所だけである。

| 置き場                | 組み立ての場所                            | 置くもの                                                                          |
| --------------------- | ----------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/web/src`        | `pages/`、`layouts/`、`content.config.ts` | URL ごとのページ、ページの外枠、collection の定義                                 |
| `apps/playground/src` | `app/`                                    | 起動のエントリーポイント、`runtimes` の読み取りと画面の切り替え、機能を並べる配置 |

- `pages/` と `layouts/` には、業務の処理を置かない。データの取得と計算は data、domain、機能に置き、ページはそれらを呼び出して並べる。

## Role Files

役割ファイルには、規則のデフォルトである 4 つの名前の形を採用する。  
組み直し中は、機能の全ファイルにこの形を求める設定（`requireRoles`）を `false` に保ち、2 アプリの組み直し完了後（[#486](https://github.com/Fukuemon/fukuemon.dev/issues/486)）に `true` へ切り替える。

| 役割      | 名前の形                                 | 参照しないもの                                     |
| --------- | ---------------------------------------- | -------------------------------------------------- |
| logic     | `*.logic.ts`                             | React、data の層、view、container、hook            |
| view      | `*.view.tsx`                             | data の層、container、hook。型だけの import は許す |
| hook      | `use[A-Z]*.ts`（例: `useLayoutMode.ts`） | view、container                                    |
| container | `*.container.tsx`                        | 禁止しない                                         |

- 既存の `use` で始まる hook のファイルは、この hook の形に該当する。
- 組み立ての場所から、機能の view を直接 import しない。
- ファイル名は、コンポーネントの `.tsx` を PascalCase、hook を camelCase、それ以外の `.ts` を kebab-case にする。

## Lint Rule Options

- 規則は `lint/fvsa-rule.mjs` に置き、`lint/oxlint-plugin.mjs` が `fvsa` という名前の plugin としてまとめる。これを `oxlint.config.ts` の `jsPlugins` で読み込む。
- `pnpm run lint` で動作し、`pnpm run check` と CI の `Check` が実行する。
- `fvsa/layer-dependencies` と `fvsa/role-files` に渡す値は次のとおり。`layers` と `roles` はデフォルト値を使う。

  | option            | 値                                                                                                                                         |
  | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
  | `roots`           | `apps/web/src`、`apps/playground/src`。別のアプリの置き場への相対 import を防ぐため、どちらのアプリにも両方を渡す                          |
  | `aliases`         | `~/` を `apps/web/src/` に割り当てる                                                                                                       |
  | `compositionRoot` | アプリごとの override で、Composition Root セクションに示した値を渡す                                                                      |
  | `requireRoles`    | `false`。組み直し中は維持し、2 アプリの組み直し完了後（[#486](https://github.com/Fukuemon/fukuemon.dev/issues/486)）に `true` へ切り替える |

- `oxlint.config.ts` の `FVSA_PENDING` に列挙したディレクトリでは、`fvsa` の層へ組み直すまで規則を無効にする（段階指定）。組み直したタスクで行を削除し、すべて削除した段階で 2 アプリ全体の必須検査にする（[#460](https://github.com/Fukuemon/fukuemon.dev/issues/460)）。
- `apps/web/src/content/` は、段階指定とは別に、規則を無効のまま維持する（`ARTICLE_SOURCES`）。

## Promotion

デフォルトの方針どおり、2 つ目の機能が同じコードを使うことになった時点で、共有の層へ移す。  
機能を削除するか、共有の層の使い手が減ったら、スキル place-fvsa-code の `find-demotion-candidates.mts` に 2 つの置き場を `--root` で渡し、1 つの機能だけが使うものを機能へ戻す。
