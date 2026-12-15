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
verified_commit: 0e2c7568
---

# 層と置き場

`apps/web/src` と `apps/playground/src` のコードを置く層と、層の間で参照してよい向き。  
置く場所を決める手順は、スキル place-fvsa-code にある。  
各アプリのディレクトリと、機能の中の分け方は、[サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md) と [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md) にある。

## Roots

- `apps/web/src`: サイト（Astro）
- `apps/playground/src`: プレイグラウンド（Vite の React）

次のディレクトリは置き場に入れない。

- `packages/*`: ワークスペースのパッケージで、2 つのアプリからパッケージの名前で import する。依存の向きは [コードベースの境界と依存規約](boundaries.md#dependency-rules) にある。
- `apps/web/src/content/`: 記事の原稿と、訪問者の実行環境で動かすサンプルのコードの置き場で、アプリのコードではない。
- `apps/docs-site`、`infra/`、ルートの `scripts/`

`apps/web/src/styles/` の CSS は lint が読まないので、層に入れずに置く。

## Layers

2 つのアプリに、同じ 4 つの層と向きを当てる。

| 層       | ディレクトリ       | 責務                                                                                                                                                                    | 参照してよい層                             |
| -------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| features | `features/<機能>/` | 機能に固有の画面、処理、状態、データの取得                                                                                                                              | data、domain、shared。別の機能は参照しない |
| data     | `data/`            | 2 つ以上の機能が使うデータの取得、永続化、外部のデータの変換                                                                                                            | domain、shared                             |
| domain   | `domain/`          | 2 つ以上の機能が使う型、不変条件、業務の計算。I/O と React を持たない                                                                                                   | `shared/lib/`                              |
| shared   | `shared/`          | 2 つ以上の機能が使う、業務の知識を持たない UI の部品、純粋な関数（`lib/`）、基盤の部品（`apps/playground` の `code-editor/`、`layout/`、`sql-console/`、`store/` など） | shared                                     |

アプリごとの機能は次のとおり。

| 置き場                | 機能                                                       |
| --------------------- | ---------------------------------------------------------- |
| `apps/web/src`        | `articles`、`playground-catalog`、`og-image`、`top-garden` |
| `apps/playground/src` | `node-workspace`、`sql-workspace`                          |

- 機能の下は 1 段までにし、子から親の直下と兄弟の子を参照しない。トップの庭の `ink/`、`scene/`、`stage/` もこの規則に従う。
- 型だけの import も、層の向きで判定する。
- `?worker&url` や `?raw` の接尾辞を付けた import も、ほかの import と同じく、指す先のディレクトリで判定する。

## Composition Root

組み立ての場所は層の外にあり、層を参照してよく、どの層からも参照されない。  
2 つの機能を並べるのは、組み立ての場所だけである。

| 置き場                | 組み立ての場所                            | 置くもの                                                                          |
| --------------------- | ----------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/web/src`        | `pages/`、`layouts/`、`content.config.ts` | URL ごとのページ、ページの外枠、collection の定義                                 |
| `apps/playground/src` | `app/`                                    | 起動のエントリーポイント、`runtimes` の読み取りと画面の切り替え、機能を並べる配置 |

- `pages/` と `layouts/` には、業務の処理を置かない。データの取得と計算は data、domain、機能に置き、ページはそれを呼んで並べる。

## Role Files

規則のデフォルトの 4 つの形を採用する。  
機能のファイルの全部に形を求めること（`requireRoles`）は有効にしない。

| 役割      | 名前の形                                 | 参照しないもの                                     |
| --------- | ---------------------------------------- | -------------------------------------------------- |
| logic     | `*.logic.ts`                             | React、data の層、view、container、hook            |
| view      | `*.view.tsx`                             | data の層、container、hook。型だけの import は許す |
| hook      | `use[A-Z]*.ts`（例: `useLayoutMode.ts`） | view、container                                    |
| container | `*.container.tsx`                        | 止めない                                           |

- 既にある `use` で始まる hook のファイルは、hook の形に当たる。
- 組み立ての場所から、機能の view を直接 import しない。
- ファイルの名前は、コンポーネントの `.tsx` を PascalCase、hook を camelCase、それ以外の `.ts` を kebab-case にする。

## Lint Rule Options

- 規則は `lint/fvsa-rule.mjs` にあり、`lint/oxlint-plugin.mjs` が `fvsa` の名前の plugin に包む。`oxlint.config.ts` の `jsPlugins` で読む。
- `pnpm run lint` で動き、`pnpm run check` と CI の `Check` が呼ぶ。
- `fvsa/layer-dependencies` と `fvsa/role-files` に渡す値は次のとおり。`layers` と `roles` はデフォルト値を使う。

  | option            | 値                                                                                                                     |
  | ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
  | `roots`           | `apps/web/src`、`apps/playground/src`。別のアプリの置き場への相対の import を止めるため、どちらのアプリにも 2 つを渡す |
  | `aliases`         | `~/` を `apps/web/src/` に当てる                                                                                       |
  | `compositionRoot` | アプリごとの override で、上の Composition Root の値を渡す                                                             |
  | `requireRoles`    | `false`                                                                                                                |

- `oxlint.config.ts` の `FVSA_PENDING` に並べたディレクトリは、`fvsa` の層へ組み直すまで規則を無効にする（段階指定）。組み直したタスクで行を消し、全てを消して 2 アプリ全体の必須の検査にする（[#460](https://github.com/Fukuemon/fukuemon.dev/issues/460)）。
- `apps/web/src/content/` は、段階指定と別に、規則を無効にしたままにする（`ARTICLE_SOURCES`）。

## Promotion

デフォルトのとおり、2 つ目の機能が同じコードを使うことになった時点で、共有の層へ移す。  
機能を消すか、共有の層の使い手を減らしたら、スキル place-fvsa-code の `find-demotion-candidates.mts` に 2 つの置き場を `--root` で渡し、1 つの機能だけが使うものを機能へ戻す。

1 つの機能の中の複数の子（トップの庭の `ink/`、`scene/`、`stage/`）が共有する計算と型は、子から親の直下を参照できないため `domain/` か `shared/lib/` に置き、降格の候補に出ても機能へ戻さない。
