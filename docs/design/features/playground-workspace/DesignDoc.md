---
type: feature-design
title: プレイグラウンドのワークスペース
description: 1 つの画面のワークスペースの、ペインと実行環境の対応、origin と配信、ペインの間の要求の流れ、起動と読み込みの順、状態の置き場、コードの置き場、ADR の対応
status: draft
---

# プレイグラウンドのワークスペース

## Overview

ワークスペースは、`play.fukuemon.dev` の 1 つの画面に、エディタ、Node と React、Go、SQL、ブラウザ、シェルのペインを並べる。
訪問者のコードは、訪問者のブラウザの中の 4 つの実行環境（WebContainers、PGlite、Go のコンパイラと sandbox、unkernel）で動く。
この文書は、実行環境の並べ方と、実行環境の間のつなぎの全体を書く。

- 全体の構成とホスト名は、[fukuemon.dev Design Doc](../../DesignDoc.md) にある。

- ツールごとのページの設計（ディレクトリ、`NodeRuntime` の型、保存、SQL を送る形式）は、[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md) にある。

## Scope

持つもの

- ペインと、ペインが動く実行環境と origin の対応
- origin ごとの配信と、レスポンスヘッダ
- ペインの間の要求の流れ
- ページを開いてから最初のプレビューまでと、Go、SQL、シェルを初めて使うときの読み込みの順
- 訪問者のブラウザに保存する状態の置き場
- 画面と実行環境のコードの置き場

持たないもの

- 実行環境ごとのインターフェースの型と store。[プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md#noderuntime) が持つ。
- 記事の Markdown からプロジェクトを作る形。ADR-0049 が持つ。
- AI のエージェントからの操作。ADR-0044、ADR-0045、ADR-0063 が持つ。

## Design

### ペインと実行環境

ペインごとに、動く環境、origin、保存先は次のとおり。

| ペイン        | 動く環境                                                                                        | origin                                                                             | 保存先                                                                |
| ------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| エディタ      | ページ                                                                                          | `play.fukuemon.dev`                                                                | WebContainers の fs。保存の操作で、IndexedDB の訪問者のファイルに書く |
| Node と React | WebContainers                                                                                   | `webcontainer-api.io` のサブドメイン                                               | WebContainers の fs                                                   |
| Go            | ビルドはページのコンパイラの Web Worker、実行は sandbox の iframe の中のプログラムの Web Worker | ビルドは `play.fukuemon.dev`、実行は `go-sandbox.fukuemon.dev` の opaque な origin | メモリだけ。保存のたびにビルドし直す                                  |
| SQL           | ページの Web Worker の PGlite。Go と Node のコードと共有する                                    | `play.fukuemon.dev`                                                                | IndexedDB の PGlite の DB                                             |
| ブラウザ      | ページの iframe                                                                                 | 開く URL による                                                                    | なし                                                                  |
| シェル        | unkernel の Alpine（Web Worker）                                                                | `play.fukuemon.dev`                                                                | IndexedDB の VM の持続ディスク                                        |

- Node と npm の実行は WebContainers で行う（[ADR-0033](../../../adr/0033-webcontainers-for-node.md)）。
- SQL は PGlite で動かす（[ADR-0053](../../../adr/0053-pglite-database-in-playground.md)）。
- Go のコードは、Go のコンパイラとリンカの WASM でビルドし、sandbox の iframe の中の Web Worker で動かす（[ADR-0085](../../../adr/0085-go-with-compiler-wasm.md)）。
- シェルは unkernel の Alpine で動かす（[ADR-0086](../../../adr/0086-shell-pane-with-unkernel-and-fetch-routes.md)）。

### origin と配信

ワークスペースは、`play.fukuemon.dev`、`go-sandbox.fukuemon.dev`、`webcontainer-api.io` の 3 つの origin で動く。
distro のイメージと許したホストの応答は、`shell.fukuemon.dev` の Worker から受ける。
次の図は、origin ごとに何を配り、ゲストの外への HTTP がどこを通るかを示す。

![ワークスペースの origin と配信](diagrams/origins.drawio.svg)

| ホスト名                  | 配るもの                                                                                                | レスポンスヘッダ                                                                  | ADR                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `play.fukuemon.dev`       | ワークスペースのページ、JS、WASM（Worker `fukuemon-dev-play` の静的アセット）                           | `/workspace/*` に COOP、COEP、CORP。Web Worker のスクリプトの `/assets/*` に COEP | [ADR-0034](../../../adr/0034-playground-origin-and-embedding.md)、[ADR-0046](../../../adr/0046-playground-workspace-screen-and-urls.md) |
| `go-sandbox.fukuemon.dev` | sandbox の iframe の文書                                                                                | CSP（`default-src 'none'`）、COEP、CORP                                           | [ADR-0085](../../../adr/0085-go-with-compiler-wasm.md)                                                                                  |
| `shell.fukuemon.dev`      | `/images/` で distro のイメージ（R2 の bucket から読む）。`/fetch/<ホスト>/<パス>` で許したホストの応答 | CORS                                                                              | [ADR-0086](../../../adr/0086-shell-pane-with-unkernel-and-fetch-routes.md)                                                              |
| `webcontainer-api.io`     | WebContainers の実行環境（StackBlitz の配信）                                                           | StackBlitz が決める                                                               | [ADR-0033](../../../adr/0033-webcontainers-for-node.md)                                                                                 |

- `/node/`、`/sql/`、`/go/` は、`/workspace/?tool=<ツール>&project=<埋め込みの ID>` へ転送する。
- ゲストの平文の HTTP は、unkernel の `fetchRoutes` が受け、ブラウザの `fetch()` で取りに行く。
  - `registry.npmjs.org`、`proxy.golang.org`、`sum.golang.org` は、直接取りに行く。
  - `dl-cdn.alpinelinux.org` は、`shell.fukuemon.dev` の `/fetch/` を通す。
  - ほかのホスト、`https://` の URL、`POST` は断る。

### 要求の流れ

ペインの間の要求は、全てページの `@fukuemon/workspace-runtime` が中継し、実行環境どうしは直接つながらない。
次の図は、つなぎごとに、何をどの形で渡すかを示す。

![ワークスペースのペインの間の要求の流れ](diagrams/request-paths.drawio.svg)

| つなぎ                             | 中継の形                                                                                                                                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ブラウザのペインから Go のサーバー | ブラウザのペインの HTTP のリクエストを、WebContainers の bridge が受けて 1 行にし、ページが `GoRunner` の HTTP の操作でプログラムの Web Worker の `playhost` に渡す                                                           |
| Go から PGlite                     | `playhost` の driver が `postMessage` で SQL を送り、ページが PGlite で実行する                                                                                                                                               |
| Node から PGlite                   | Node のコードの `pg` が Unix ドメインソケットで DB の中継のプロセスにつなぎ、中継のプロセスがワイヤプロトコルのメッセージを 1 行にしてページに渡す。ページが `@fukuemon/sql-runtime` のワイヤプロトコルを受ける操作で実行する |
| IDE のファイルとシェル             | WebContainers の fs を正とし、ページが内容の変わったファイルを両方の向きに写す。ゲストの `/mnt/ide` には、`MemoryFs` を 9p で mount する                                                                                      |
| シェルから WebContainers           | ゲストの HTTP の接続を TCP のまま vsock でページに渡し、WebContainers の relay がポートにつなぐ                                                                                                                               |
| WebContainers からシェル           | WebContainers の vmbridge が HTTP のリクエストを 1 行にし、ページが `vm.fetch` でゲストに送る                                                                                                                                 |

- SQL のペイン、Go、Node のコードから PGlite への要求は、ページの 1 つのキューに通し、1 つずつ渡す。トランザクションの途中は、同じ接続の要求だけを通す（[ADR-0053](../../../adr/0053-pglite-database-in-playground.md) の Decision 1）。
- つなぎの決定は、[ADR-0048](../../../adr/0048-runtime-interfaces-and-bridges.md) の Decision 5 にある。

### 起動と読み込みの順

ページを開くと、ページは Node の実行環境を起動する。
Go のコンパイラ、PGlite、シェルの実行環境は、それぞれを初めて使うときに読み込む。
記事の埋め込みでは、訪問者がボタンを押して iframe を作ったときが、ページを開いたときに当たる（[ADR-0034](../../../adr/0034-playground-origin-and-embedding.md)）。

```mermaid
sequenceDiagram
  actor V as 訪問者
  participant P as ページ
  participant WC as WebContainers
  participant C as コンパイラの Web Worker
  participant S as sandbox の iframe
  participant PG as PGlite
  participant U as unkernel
  V->>P: ページを開く
  P->>WC: boot、mount、npm install
  WC-->>P: server-ready
  P-->>V: 最初のプレビュー
  V->>P: Go を実行するか、Go のファイルを保存する
  opt 初めて Go を動かす
    P->>C: init（コンパイラ、リンカ、標準ライブラリの束）
  end
  P->>C: build（package main と playhost）
  alt ビルドに成功した
    C-->>P: WASM
    P->>S: 前の Web Worker を終了し、新しい Web Worker で start（WASM を transfer）
  else ビルドに失敗した
    C-->>P: コンパイルのエラー
    P-->>V: ログにエラーを出す。前のプログラムは動かしたまま
  end
  V->>P: SQL を実行する（Go か Node のコードが初めて DB に接続したときも同じ）
  opt 初めて DB を使う
    P->>PG: PGlite を読み込み、IndexedDB の DB を開く。無ければ作り、初期データの SQL を実行する
  end
  P->>PG: SQL
  PG-->>P: 結果
  V->>P: シェルのペインを開く
  P->>U: SDK、kernel、distro のイメージを読み込み、createKernel
  U-->>P: Alpine が使える
  P->>U: /mnt/ide を 9p で mount
```

- ページを開いたときに Node の実行環境を起動すること、起動のコマンド、起動し直す形は、[ADR-0076](../../../adr/0076-node-runtime-boot-commands-and-restart.md) が決めている。
- `node_modules` は保存しないので、再訪のたびに npm install を実行する（[ADR-0077](../../../adr/0077-save-visitor-files.md)）。

### 状態の置き場

ワークスペースは、訪問者のブラウザの IndexedDB に、3 つの状態を保存する。

| 状態              | 置き場                                        | 書く処理                                                                                                                                                   | ADR                                                                        |
| ----------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 訪問者のファイル  | 埋め込みの ID ごとの DB                       | 保存の操作                                                                                                                                                 | [ADR-0077](../../../adr/0077-save-visitor-files.md)                        |
| DB                | 埋め込みの ID ごとの PGlite の `idb://` の DB | SQL のペイン、Go の `database/sql`、Node の `pg`。SQL のペインの操作で DB だけを、ページのヘッダの「初期の状態に戻す」でファイルと一緒に、初期の状態に戻す | [ADR-0053](../../../adr/0053-pglite-database-in-playground.md)             |
| VM の持続ディスク | unkernel のデータディスク                     | ゲストの書き込み。シェルのペインのボタンで消す                                                                                                             | [ADR-0086](../../../adr/0086-shell-pane-with-unkernel-and-fetch-routes.md) |

- Go のプログラムの Web Worker は、sandbox の opaque な origin で動くので、どの DB も開けない。DB には、ページの PGlite を通して届く。
- 状態は、どれも `play.fukuemon.dev` の origin にある。同じ origin のほかのツールのページも読める（[ADR-0031](../../../adr/0031-subdomains-and-workers.md)）。

### コードの置き場

ワークスペースのコードは、エントリーポイント、画面、実行環境、つなぎの 4 つの層に置く。

| 層                 | 置き場                                                                                               | 持つもの                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| エントリーポイント | `apps/playground/workspace/index.html`                                                               | Vite のページのエントリーポイント。`src/workspace/` の `main.tsx` を読むだけである          |
| 画面               | `apps/playground/src/workspace/`                                                                     | ペインの React のツリー、画面の状態、起動の Promise                                         |
| つなぎ             | `packages/workspace-runtime/`                                                                        | 実行環境の間のつなぎと、WebContainers に置く bridge、relay、vmbridge、DB の中継のスクリプト |
| 実行環境           | `packages/node-runtime/`、`packages/sql-runtime/`、`packages/go-runtime/`、`packages/shell-runtime/` | 実行環境ごとの型、store、関数                                                               |

- 画面は、つなぎと実行環境の package を読む。つなぎは、実行環境の package のインターフェースの型を読む。実行環境の package は、つなぎと画面を読まない。
- つなぎと実行環境の package は、React、`@fukuemon/ui`、`@fukuemon/playground-project`、`apps/playground` に依存しない。
- `@webcontainer/api` を import できるのは、`packages/node-runtime/src/webcontainer/` だけである。
- エントリーポイントと画面の置き場は [ADR-0046](../../../adr/0046-playground-workspace-screen-and-urls.md) の Decision 4、package の置き場は [ADR-0048](../../../adr/0048-runtime-interfaces-and-bridges.md) の Decision 3 にある。

### ADR の対応

ワークスペースの判断を決めている ADR は次のとおり。

| 関心                                                          | ADR                                                                        |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| サブドメインと Worker の割り当て                              | [ADR-0031](../../../adr/0031-subdomains-and-workers.md)                    |
| Node と npm の実行環境                                        | [ADR-0033](../../../adr/0033-webcontainers-for-node.md)                    |
| cross-origin isolation のヘッダを返すパスと、記事への埋め込み | [ADR-0034](../../../adr/0034-playground-origin-and-embedding.md)           |
| 画面の構成、URL、コードの置き場                               | [ADR-0046](../../../adr/0046-playground-workspace-screen-and-urls.md)      |
| 実行環境のインターフェースと、実行環境の間のつなぎ            | [ADR-0048](../../../adr/0048-runtime-interfaces-and-bridges.md)            |
| SQL の実行環境                                                | [ADR-0053](../../../adr/0053-pglite-database-in-playground.md)             |
| 訪問者のファイルの保存                                        | [ADR-0077](../../../adr/0077-save-visitor-files.md)                        |
| Go のビルドと、動かすコードの隔離                             | [ADR-0085](../../../adr/0085-go-with-compiler-wasm.md)                     |
| シェルのペインと、外へのネットワーク                          | [ADR-0086](../../../adr/0086-shell-pane-with-unkernel-and-fetch-routes.md) |

## Interface

### 置くファイル

- この文書だけを置く。

### 動くチェック

- `pnpm exec textlint` と、docs のフックの `check-links.mjs` が、この文書を見る。
