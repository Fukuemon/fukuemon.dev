---
type: feature-design
title: プレイグラウンドのコードの実行環境
description: コードの実行環境の画面の、ペインと実行環境の対応、origin と配信、ペインの間の要求の流れ、起動と読み込みの順、状態の置き場、コードの置き場、ADR の対応
status: draft
---

# プレイグラウンドのコードの実行環境

## Overview

コードの実行環境は、`play.fukuemon.dev` の 1 つの画面に、エディタ、Node と React、Go、SQL、ブラウザ、シェルのペインを並べる。
訪問者のコードは、訪問者のブラウザの中で、unkernel、PGlite、Go のコンパイラと sandbox が動かす。
この文書は、実行環境の並べ方と、実行環境の間のつなぎの全体を書く。

- 全体の構成とホスト名は、[fukuemon.dev Design Doc](../../DesignDoc.md) にある。

- ツールのページの設計（ディレクトリ、状態、保存、起動の流れ）は [プレイグラウンドの Design Doc](../../../../apps/playground/DesignDoc.md) に、実行環境ごとの型と store は [Node](../../../../packages/node-runtime/DesignDoc.md)、[SQL](../../../../packages/sql-runtime/DesignDoc.md)、[Go](../../../../packages/go-runtime/DesignDoc.md) の実行環境の Design Doc にある。

## Scope

持つもの

- ペインと、ペインが動く実行環境と origin の対応
- origin ごとの配信と、レスポンスヘッダ
- ペインの間の要求の流れ
- ページを開いてから最初のプレビューまでと、Go、SQL、シェルを初めて使うときの読み込みの順
- 訪問者のブラウザに保存する状態の置き場
- 画面と実行環境のコードの置き場

持たないもの

- 実行環境ごとのインターフェースの型と store。実行環境ごとの package の Design Doc（[Node](../../../../packages/node-runtime/DesignDoc.md#noderuntime)、[SQL](../../../../packages/sql-runtime/DesignDoc.md)、[Go](../../../../packages/go-runtime/DesignDoc.md)）が持つ。
- 記事の Markdown からプロジェクトを作る形。[playground-projects-as-json](../../../adr/playground-projects-as-json.md) が持つ。
- AI のエージェントからの操作。[ai-operations-with-webmcp](../../../adr/ai-operations-with-webmcp.md)、[ai-operations-permission](../../../adr/ai-operations-permission.md)、[ai-operations-for-sql-and-go](../../../adr/ai-operations-for-sql-and-go.md) が持つ。

## Design

### ペインと実行環境

ペインごとに、動く環境、origin、保存先は次のとおり。

| ペイン        | 動く環境                                                                                        | origin                                                                             | 保存先                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| エディタ      | ページ                                                                                          | `play.fukuemon.dev`                                                                | 起動まではファイルの表、起動後は作業ディレクトリ。IndexedDB に保存する |
| Node と React | unkernel                                                                                        | `play.fukuemon.dev`                                                                | Node の作業ディレクトリ                                                |
| ログ          | ページで npm install と起動コマンドの出力を表示する                                             | `play.fukuemon.dev`                                                                | メモリだけ                                                             |
| ターミナル    | Node の実行環境のシェル                                                                         | `play.fukuemon.dev`                                                                | Node の作業ディレクトリ                                                |
| Go            | ビルドはページのコンパイラの Web Worker、実行は sandbox の iframe の中のプログラムの Web Worker | ビルドは `play.fukuemon.dev`、実行は `go-sandbox.fukuemon.dev` の opaque な origin | メモリだけ。ファイルを変えるたびに自動でビルドし直す                   |
| SQL           | ページの Web Worker の PGlite。Go と Node のコードと共有する                                    | `play.fukuemon.dev`                                                                | IndexedDB の PGlite の DB                                              |
| ブラウザ      | ページの iframe                                                                                 | 開く URL による                                                                    | なし                                                                   |
| シェル        | unkernel の Alpine（Web Worker）                                                                | `play.fukuemon.dev`                                                                | IndexedDB の VM の持続ディスク                                         |

- Node と npm の実行は unkernel で行う（[packages/node-runtime の node-runtime-with-unkernel](../../../../packages/node-runtime/adr/node-runtime-with-unkernel.md)）。
- Node の実行環境の出力は、起動コマンドと自動の `npm install` の行の並び（ログ、`CommandLog`）と、Node の実行環境のシェルの出力と入力（ターミナル、`ShellTerminal`）に分けて持つ。
  - ログは入力を受けず、行を出し始めた時刻と配色を付けて 1 行ずつ表示し、同じ行を書き換える出力は最後の状態だけを新しい 1,000 行まで残す。出力の 1 行は 10,000 文字までとし、自動で読み上げず、複数行をコピーすると本文だけが入る。
  - ターミナルはシェルへ入力を送り、端末の面の上に外へ移るキーを案内する行と、補助のキーの行、文字の面を持つ。
- SQL は PGlite で動かす（[shared-pglite](../../../adr/shared-pglite.md)）。
- Go のコードは、Go のコンパイラとリンカの WASM でビルドし、sandbox の iframe の中の Web Worker で動かす（[packages/go-runtime の go-compiler-wasm](../../../../packages/go-runtime/adr/go-compiler-wasm.md)）。
- シェルは unkernel の Alpine で動かす（[shell-pane-with-unkernel](../../../adr/shell-pane-with-unkernel.md)）。未実装である。

### 記事のバーとペイン

記事では、バーから枠に `connect`（`controlsPanes`）、`show-pane`、`set-typing`、`set-window-height`、`save`、`run`、`set-theme`、`prepare-switch` を送る。  
枠は使えるペインと使えない理由（`ready`）、選択中のペインと保存・実行・起動の状態（`state`）、`npm install` の途中かどうか（`install-state`）を返す。  
面を広げる要求（`expand`）と教材切り替えの判定結果（`switch-result`）も返す。  
`controlsPanes: true`（幅 48rem 未満）の接続中は幅と高さにかかわらずタブの帯を出さず、選んだペインと枠の「…」メニューを表示する。Node の「…」には「実行環境を起動し直す」「キーの一覧」「保存の状態について」「ライセンス」と、保存があるときの末尾の「初期の状態に戻す」を置く。SQL だけの「…」には「キーの一覧」「保存の状態について」と、保存や変更があるときの末尾の「初期の状態に戻す」を置く。  
`controlsPanes: false`（幅 48rem 以上）の接続中は、高さ 500px 以上なら幅にかかわらず上下の配置にし、高さ 500px 未満なら左の縦のタブの狭い配置にする。  
画面のキーボードで入力している間（幅 48rem 未満または高さ 500px 未満）は、記事が `set-typing` で知らせる。  
枠は `controlsPanes` の値によらず教材名の帯、ペインのタブの帯、状態の行、浮かぶ件数のボタンを隠し、キーボードを閉じると戻す。  
枠から `ready` が届かないときやバージョンが合わないときは、記事のバーに「記事」と「コード」の 2 つを残し、枠のタブで操作させる。  
メッセージの型とデータの検証は `@fukuemon/playground-project` に置き、[記事](../../../../apps/web/DesignDoc.md#記事と埋め込み枠)と[枠](../../../../apps/playground/DesignDoc.md#記事との通信)がそれぞれ送信元を確認する。

- ADR: [記事のバーと埋め込み枠で送信元を確認し、postMessage でペインを切り替える](../../../adr/article-bar-controls-embed-frame.md)

### 使う実行環境の選び方

ページは、search params の `runtimes` と教材の組み合わせで使えるペインを決める（[apps/playground の code-screen-and-runtimes](../../../../apps/playground/adr/code-screen-and-runtimes.md)）。
`runtimes` が無いときは、4 つ全てを選んだことにする。
PGlite は、`sql` を選んでいなくても、Node か Go のコードが DB に接続したときに読み込む。
`go` を選んだときは、Go のサーバーのプレビューのために `node` も起動する。

| 出すもの                            | 出す条件                    |
| ----------------------------------- | --------------------------- |
| ファイルの一覧、エディタ            | `node` か `go` を選んだとき |
| プレビュー、実行、ログ、ターミナル  | `node` か `go` を選んだとき |
| コンソール、ネットワーク            | `node` か `go` を選んだとき |
| SQL のパネル、ER 図、テーブルの一覧 | `sql` を選んだとき          |
| Alpine のシェル                     | `shell` を選んだとき        |

- `sql` だけを選んだときは、ページのヘッダ、テーブルの一覧、SQL のパネル、ER 図だけを出す。テーブルの一覧は、ほかのときのファイルの一覧の場所に置く。単独の広い配置では、左にテーブルの一覧（幅 240px）、右の上にエディタ、下に「結果」と「ER 図」のタブを置き、実行は帯の「実行」で行う。エディタと結果の境界は動かせる。画面の高さに収め、結果の中だけをスクロールさせる。「SQL を実行」は埋め込みのうち `controlsPanes: true` 以外の枠（未接続の枠と `controlsPanes: false` の枠）に置く。
- `sql` とほかの実行環境を一緒に選んだときは、テーブルの一覧を、SQL のパネルの左に畳んで置く。
- テーブルの一覧と ER 図は、ページの PGlite の `information_schema` を、`SqlDatabase` で読む。読み直すのは、ページを開いたとき、SQL を実行した後、DB を初期の状態に戻した後である。
  - SQL だけの画面で DB の読み込みに失敗して「実行」が終わった後は、次に「実行」を押すか「初期の状態に戻す」まで、テーブルの一覧と ER 図は DB を読まない。  
    その間は、前に読めたテーブルの一覧と ER 図があれば表示し、無ければ読めなかったことを表示する。
- ER 図は、単独の画面では広い配置（幅 48rem 以上かつ高さ 500px 以上）のときだけテーブルを横に並べ、ほかは縦に並べる。  
  記事の中の枠では、枠の幅が 48rem 以上で、記事のウィンドウの高さが 500px 未満でないときにテーブルを横に並べ、ほかは縦に並べる。  
  記事の中の枠では枠の高さを見ず、記事と接続できない枠では枠の幅だけで決め、幅または高さの条件が変わると描き直す。
- 単独の PC の配置（幅 48rem 以上、高さ 500px 以上）で教材を開いた画面と読み込み中は、共通のヘッダーを出さない。  
  教材を開いた画面では帯を `main` の外に置いてページのヘッダーにし、ペインを余白 `--app-space-md`、角 `--app-radius-sheet`、影と枠線の枠で囲み、ペインの角は丸めない。  
  単独の PC の配置で教材を開けないときとライセンスの画面では、上に高さ 64px の共通のヘッダー（署名のロゴ、「記事」「プレイグラウンド」、明るさのボタン）を置く。  
  記事の埋め込みは枠で囲まない。
- 広い配置の下のパネルのタブは、ログ、コンソール、ネットワーク、ターミナルを 1 段に並べ、DB を使う教材では SQL と ER 図も並べる。  
  最初に前に出すタブは、`runtimes` の先頭の値で決める（`sql` は SQL、それ以外はログ。`shell` の Alpine のシェルは未実装）。
- 記事と接続し `controlsPanes: false` で高さ 500px 以上のときは、幅にかかわらず上下の配置にする。  
  Node の教材は上にファイルの一覧とエディタ、下に「プレビュー、ログ、コンソール、ネットワーク、ターミナル」（DB の教材は「SQL、ER 図」が続く）を並べ、初めは「プレビュー」を開く。  
  SQL だけの教材は上に入力欄、下に「結果、テーブル、ER 図」を並べ、件数と時間は結果の上に出す。
- エディタを出さないときは、幅 768px 未満で、出している下のタブの先頭を開く。下のタブが 1 つだけのときは、下のタブを出さない。
- 狭い配置の下のバーは、DB を使う Node の教材では「エディタ、プレビュー、ログ、ターミナル、SQL」、ほかの Node の教材では「エディタ、プレビュー、ログ、ターミナル」の順に並べる。コンソールとネットワークは「ログ」の中の「ログの切り替え」で切り替える。ターミナルのタブに切り替えは無い。
- 単独のページの狭い配置では、SQL だけの教材の下のバーを「エディタ、結果、テーブル、ER 図」の順にする。記事に埋め込んだコードのバーの並びと、使わない項目も残して理由を出す決定は変えない。
- SQL だけの画面では、幅 768px 以上かつ高さ 500px 以上で画面全体を画面の高さに収める。`node` も `go` も選ばないほかの組み合わせでは、幅 768px 以上で、下のパネルを画面の高さまで伸ばす。

### origin と配信

コードの画面は `play.fukuemon.dev` で配信し、Go のプログラムは `go-sandbox.fukuemon.dev` の iframe に隔離する。
distro のイメージと許したホストの応答は、`runtime-images.fukuemon.dev` の Worker から受ける。
unkernel の Node の実行環境は、同じ Worker から Node のイメージとカーネルを受け、プレビューを `preview.fukuemon.dev` に表示する。
次の図は、origin ごとに何を配り、ゲストの外への HTTP がどこを通るかを示す。
`/fetch/` の中継とシェルのペインは未実装である。
本番の `runtime-images.fukuemon.dev` はまだ無く、配信の状態は [context/operations/deploy.md](../../../../context/operations/deploy.md#deployment-conditions) にある。

![コードの実行環境の origin と配信](diagrams/origins.drawio.svg)

| ホスト名                      | 配るもの                                                                                                                                         | レスポンスヘッダ                                                                                 | ADR                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `play.fukuemon.dev`           | コードの実行環境のページ、JS、WASM（Worker `fukuemon-dev-play` の静的アセット）                                                                  | `/code/*` に COOP、COEP、CORP。DB の Web Worker のスクリプトの `/assets/pglite-worker-*` に COEP | [cross-origin-isolation-scope](../../../adr/cross-origin-isolation-scope.md)、[apps/playground の code-screen-and-runtimes](../../../../apps/playground/adr/code-screen-and-runtimes.md) |
| `go-sandbox.fukuemon.dev`     | sandbox の iframe の文書                                                                                                                         | CSP（`default-src 'none'`）、COEP、CORP                                                          | [go-sandbox-origin](../../../adr/go-sandbox-origin.md)                                                                                                                                   |
| `runtime-images.fukuemon.dev` | `/images/` で distro のイメージと、unkernel の Node のイメージとカーネル（R2 の bucket から読む）。`/fetch/<ホスト>/<パス>` で許したホストの応答 | CORS                                                                                             | [shell-pane-with-unkernel](../../../adr/shell-pane-with-unkernel.md)                                                                                                                     |
| `preview.fukuemon.dev`        | unkernel の Node のプレビューの中継のページと Service Worker                                                                                     | COEP、CORP、中継のページに `frame-ancestors`                                                     | [packages/node-runtime の preview-on-sibling-origin](../../../../packages/node-runtime/adr/preview-on-sibling-origin.md)                                                                 |

- `/node/`、`/sql/`、`/go/` のパスは置かず、`/code/` へ転送しない（[apps/playground の code-screen-and-runtimes](../../../../apps/playground/adr/code-screen-and-runtimes.md)）。
- ゲストの平文の HTTP は、unkernel の `fetchRoutes` が受け、ブラウザの `fetch()` で取りに行く。
  - `registry.npmjs.org`、`proxy.golang.org`、`sum.golang.org` は、シェルのゲストからは直接取りに行く。
  - unkernel の Node の `npm install` は、registry の応答を Edge でキャッシュする（[packages/node-runtime の unkernel の実装](../../../../packages/node-runtime/DesignDoc.md#unkernel-の実装)）。未実装である。
  - `dl-cdn.alpinelinux.org` は、`runtime-images.fukuemon.dev` の `/fetch/` を通す。未実装である。
  - ほかのホスト、`https://` の URL、`POST` は断る。

### 要求の流れ

ペインの間の要求は、全てページの `@fukuemon/runtime-bridge` が中継し、実行環境どうしは直接つながらない。
次の図は、つなぎごとに、何をどの形で渡すかを示す。

![コードの実行環境のペインの間の要求の流れ](diagrams/request-paths.drawio.svg)

| つなぎ                             | 中継の形                                                                                                                                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ブラウザのペインから Go のサーバー | ブラウザのペインの HTTP のリクエストを、Node の実行環境の bridge が受けて 1 行にし、ページが `GoRunner` の HTTP の操作でプログラムの Web Worker の `playhost` に渡す                                                          |
| Go から PGlite                     | `playhost` の driver が `postMessage` で SQL を送り、ページが PGlite で実行する                                                                                                                                               |
| Node から PGlite                   | Node のコードの `pg` が Unix ドメインソケットで DB の中継のプロセスにつなぎ、中継のプロセスがワイヤプロトコルのメッセージを 1 行にしてページに渡す。ページが `@fukuemon/sql-runtime` のワイヤプロトコルを受ける操作で実行する |
| IDE のファイルとシェル             | Node の実行環境の作業ディレクトリを正とし、ページが内容の変わったファイルを両方の向きに写す。ゲストの `/mnt/ide` には、`MemoryFs` を 9p で mount する                                                                         |
| シェルから Node の実行環境         | ゲストの HTTP の接続を TCP のまま vsock でページに渡し、Node の実行環境の relay がポートにつなぐ                                                                                                                              |
| Node の実行環境からシェル          | Node の実行環境の vmbridge が HTTP のリクエストを 1 行にし、ページが `vm.fetch` でゲストに送る                                                                                                                                |

- SQL のペイン、Go、Node のコードから PGlite への要求は、ページの 1 つのキューに通し、1 つずつ渡す。トランザクションの途中は、同じ接続の要求だけを通す（[shared-pglite](../../../adr/shared-pglite.md)）。
- つなぎの決定は、[runtime-packages-and-bridge](../../../adr/runtime-packages-and-bridge.md) にある。

### 起動と読み込みの順

トップレベルでページを開くと、`node` か `go` を選んでいれば、ページは Node の実行環境を起動する。SQL のパネルだけを出すときは、PGlite を読み込み、テーブルの一覧を読む（[apps/playground の pglite-load-timing](../../../../apps/playground/adr/pglite-load-timing.md)）。
Go のコンパイラ、Alpine のシェル（未実装）と、Node の実行環境と一緒のときの PGlite は、それぞれを初めて使うときに読み込む。
記事では Node の起動を、コードに触れるか、実行を指示するか、ターミナルに入力するか、「実行環境を起動し直す」を押すまで待ち、起動前と起動中の編集は記事の埋め込みに限定する。  
記事での「コードに触れる」はエディタの中を押す（`click`）か文字を入力したときとし、バーからペインを開いてフォーカスを移しただけでは起動しない。  
枠を開いたときに対応の判定だけを呼び、動かせないときは各ペインに理由を出してエディタの編集と保存を残す。  
起動前の SQL のペインは使え、Node を起動しない。  
次の図は、ページの表示から各実行環境の読み込みと実行までの順を示す。

```mermaid
sequenceDiagram
  actor V as 訪問者
  participant P as ページ
  participant N as Node の実行環境
  participant C as コンパイラの Web Worker
  participant S as sandbox の iframe
  participant PG as PGlite
  participant U as unkernel
  V->>P: ページを開く
  opt SQL のパネルだけを出す
    P->>PG: PGlite を読み込む。sql のプロジェクトは保存しない DB を作り、DB を使う Node のプロジェクトは IndexedDB の DB を開く。DB を作ったときは、初期データの SQL を実行する
    P->>PG: information_schema を読む（テーブルの一覧と ER 図）
  end
  opt node か go を選んだ
    opt 記事の枠
      P-->>V: 起動前から編集できるコードを表示する
      V->>P: コードに触れる、実行する、またはターミナルに入力する
    end
    P->>N: 起動し、起動中の書き換えを反映する
    opt 依存を入れる必要がある
      P->>N: npm install
    end
    opt 単独の初回で保存が無いか、実行を指示した
      P->>N: 起動コマンドを実行する
      P-->>V: 画面が出るまで起動の 3 段階を重ねる
      alt 画面が出る前に起動コマンドが終わるか始められない
        P-->>V: 起動の失敗を表示する
      else サーバーが待ち受けて画面を読み込む
        N-->>P: サーバーが待ち受ける
        P-->>V: 最初のプレビュー
      end
    end
  end
  V->>P: Go を実行するか、Go のファイルを変える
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
  V->>P: Alpine のシェルを開く
  P->>U: SDK、kernel、distro のイメージを読み込み、createKernel
  U-->>P: Alpine が使える
  P->>U: /mnt/ide を 9p で mount
```

- Node の実行環境の起動時期と起動のコマンドは、[apps/playground の node-runtime-boot](../../../../apps/playground/adr/node-runtime-boot.md) が決めている。起動し直す形は、[apps/playground の restart-with-current-files](../../../../apps/playground/adr/restart-with-current-files.md) が決めている。
  - 記事では起動の前と起動に失敗した後の「初期の状態に戻す」で起動せず、戻し処理中の「実行」や端末への入力も起動しない（その間の端末への入力は捨てる）。
  - 記事で起動し直すときに前の実行環境の停止が終わらなければ、5 秒で待つのをやめて編集中のコードを残したまま次の起動へ進む。
- `node_modules` は保存しないので、再訪で依存をそろえるために npm install を実行することがある（[apps/playground の save-visitor-files](../../../../apps/playground/adr/save-visitor-files.md)）。
- Node の実行環境を起動できないときは、単独のページでは初期ファイルを読み取り専用で表示し、記事では起動中の書き換えも残す。
  - 動かせない理由と対応ブラウザ（デスクトップの Chrome か Edge の最新版）は、ログ、ターミナル、プレビュー、コンソール、ネットワーク、SQL、ER 図の各ペインに表示する。
  - 根拠は [apps/playground の unrestricted-shell](../../../../apps/playground/adr/unrestricted-shell.md) と [画面仕様書](../../../screens/playground/playground-code.md) にある。

### 状態の置き場

コードの実行環境は、訪問者のブラウザの IndexedDB にファイルと DB と VM の持続ディスクを保存し、localStorage に DB を書き換えた印を置く。  
iOS と iPadOS では、sessionStorage に読み込み直しを見分ける印を置く。

| 状態                     | 置き場                                                                        | 書く処理                                                                                                                                                                                                                                                                       | ADR                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| 訪問者のファイル         | 埋め込みの ID ごとの DB                                                       | 書き換えたときの自動保存と、Command+S、Ctrl+S、「保存」ボタンによる手動保存                                                                                                                                                                                                    | [apps/playground の save-visitor-files](../../../../apps/playground/adr/save-visitor-files.md)     |
| DB                       | 埋め込みの ID ごとの PGlite の `idb://` の DB                                 | SQL のペイン、Go の `database/sql`、Node の `pg`。SQL のペインの操作で DB だけを、ページのヘッダの「初期の状態に戻す」でファイルと一緒に、初期の状態に戻す                                                                                                                     | [shared-pglite](../../../adr/shared-pglite.md)                                                     |
| VM の持続ディスク        | unkernel のデータディスク                                                     | ゲストの書き込み。シェルのペインのボタンで消す                                                                                                                                                                                                                                 | [shell-pane-with-unkernel](../../../adr/shell-pane-with-unkernel.md)                               |
| DB を書き換えた印        | localStorage の、埋め込みの ID ごとの 2 つのキー（`written` 用と `clean` 用） | 保存する DB を使う Node の教材と、それを `runtimes=sql` で開いた画面が、`written` か `clean` を書く。要求の前は `clean` のキーを消し、「初期の状態に戻す」で DB を消せたときに 2 つのキーを消す。`runtimes=sql` でも前に開いたときの印を画面の `databaseWritten` に反映する    | なし                                                                                               |
| 読み込み直しを見分ける印 | タブごとの sessionStorage の、保存のキーごとの値                              | Node の実行環境を起動する画面が、iOS と iPadOS のときだけ、動いている間に置き、`pagehide` で消して `pageshow` で置き直す。開いたときに残っていれば読み込み直しの知らせを出し、単独のページでは読んだ直後に、記事の埋め込みでは起動を始めるときにこのページの印を同じキーに置く | [apps/playground の memory-reload-notice](../../../../apps/playground/adr/memory-reload-notice.md) |

- 記事からの `save` も手動保存として扱う。一度実行したコードは手動保存が成功したら実行し直し、動いているサーバーは再起動する。
  - 自動保存と未実行のコードの保存では実行し直さない。SQL だけの画面では、一度実行した SQL も実行し直さない。
  - [保存の流れと保存できないときの案内](../../../../apps/playground/DesignDoc.md#保存)は、記事の枠と単独のページで共通にする。
- 「初期の状態に戻す」は、`databaseWritten || inTransaction` のときに確認ダイアログを出し、SQL だけの教材だけでなく DB を使う Node の教材も同じ判定にする。
  - それ以外のときは、押した直後に画面の表示だけを初期ファイルに戻して「取り消す」付きの Toast「初期の状態に戻しました」を 5 秒間表示する。ポインタかフォーカスがある間と「お知らせ」の面を開いている間は時間を数えない。接続中の枠の「…」メニュー内の操作も同じ動きにする。
  - Toast が消えたとき（5 秒経過）、または確定待ちの間に編集、実行、ターミナルの入力、「実行環境を起動し直す」、保存、サンプルの切り替え、記事からの `save`・`run`・`prepare-switch` を行ったときに確定する。端末が自分で返す応答とフォーカスの報告では確定しない。
  - DB を使う Node の教材で書き換えの判定が済んでいないときは、確定の前に判定を最長 3 秒待ち、済まないとき、判定に失敗したとき、消す直前に書き換えか未判定が分かったときは、消さずに表示を戻して確認ダイアログを出す。
  - SQL だけの画面では、確定待ちの間に書き換えか未確定トランザクションが分かったら、すぐ表示を戻して確認ダイアログを出す。
  - 確定すると保存ファイルと DB を消して実行環境を起動し直す。単独の画面では確定待ちと確定の間、エディタ、ファイルの一覧、SQL の欄を起動待ちの表示にせず、「実行環境を起動し直す」によって確定したときは起動のコマンドも実行する。起動し直しに失敗したときは、確定待ちの間の編集と SQL を保存し、次の起動と読み込み直しで出す（空のディレクトリは残らない）。
  - SQL だけの画面で DB を書き換えていない確定は、DB を消さず、保存した SQL を消して入力欄を確定する。
  - 確定前に「取り消す」を押せば起動し直さずに元の状態へ戻り、追加パッケージや除外ファイルも残る。確定前にタブを閉じると破棄が実行されず、元の保存内容が残る。
- Go のプログラムの Web Worker は、sandbox の opaque な origin で動くので、どの DB も開けない。DB には、ページの PGlite を通して届く。
- 状態は、どれも `play.fukuemon.dev` の origin にある。同じ origin のほかのツールのページも読める（[playground-origin-boundary](../../../adr/playground-origin-boundary.md)）。
- localStorage の印のキーと、印が無いときや複数タブで使うときの扱いは [プレイグラウンドの Design Doc の「保存」](../../../../apps/playground/DesignDoc.md#保存) にある。
- sessionStorage の印はタブごとにあり、タブを閉じると消える。同じ画面をほかのタブで開いても、印は分かれる。
- 記事の枠で教材を切り替えても同じタブの sessionStorage を使うため、印は教材の保存のキーごとに分ける。
- sessionStorage を取得できないか書き込めないときは、読み込み直しと判定せず、起動と端末への入力を続ける。

### コードの置き場

この画面のコードは、エントリーポイント、画面、実行環境、つなぎの 4 つの層に置く。

| 層                 | 置き場                                                                                               | 持つもの                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| エントリーポイント | `apps/playground/code/index.html`                                                                    | Vite のページのエントリーポイント。`src/app/main.tsx` を読むだけである                                             |
| 画面               | `apps/playground/src/`（`app/`、`features/`、`infrastructure/`、`domain/`、`shared/`）               | ペインの React のツリー、画面の状態、起動の Promise                                                                |
| つなぎ             | `packages/runtime-bridge/`                                                                           | 実行環境を登録する口、実行環境の間のつなぎと、Node の実行環境に置く bridge、relay、vmbridge、DB の中継のスクリプト |
| 実行環境           | `packages/node-runtime/`、`packages/sql-runtime/`、`packages/go-runtime/`、`packages/shell-runtime/` | 実行環境ごとの型、store、関数                                                                                      |

- 画面は、つなぎと実行環境の package を読む。つなぎは、実行環境の package のインターフェースの型を読む。実行環境の package は、つなぎと画面を読まない。
- つなぎと実行環境の package は、React、`@fukuemon/ui`、`@fukuemon/playground-project`、`apps/playground` に依存しない。
- `@fukuemon/node-runtime/unkernel` を import できるのは、`src/features/ide/session/launch/runtime-backend.adapter.ts` だけである。
- エントリーポイントと画面の置き場は [プレイグラウンドの Design Doc の「ディレクトリ」](../../../../apps/playground/DesignDoc.md#ディレクトリ)、package の置き場は [runtime-packages-and-bridge](../../../adr/runtime-packages-and-bridge.md) にある。

### ADR の対応

コードの実行環境の判断を決めている ADR は次のとおり。

| 関心                                                          | ADR                                                                                                                                                        |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| サブドメインと Worker の割り当て                              | [subdomains-and-workers](../../../adr/subdomains-and-workers.md)                                                                                           |
| Node と npm の実行環境                                        | [packages/node-runtime の node-runtime-with-unkernel](../../../../packages/node-runtime/adr/node-runtime-with-unkernel.md)                                 |
| cross-origin isolation のヘッダを返すパスと、記事への埋め込み | [cross-origin-isolation-scope](../../../adr/cross-origin-isolation-scope.md)                                                                               |
| 画面の構成、URL                                               | [apps/playground の code-screen-and-runtimes](../../../../apps/playground/adr/code-screen-and-runtimes.md)                                                 |
| 実行環境のインターフェースと、実行環境の間のつなぎ            | [runtime-packages-and-bridge](../../../adr/runtime-packages-and-bridge.md)                                                                                 |
| SQL の実行環境                                                | [shared-pglite](../../../adr/shared-pglite.md)                                                                                                             |
| Node の実行環境で動かせるかの判定とシェルの利用               | [apps/playground の unrestricted-shell](../../../../apps/playground/adr/unrestricted-shell.md)                                                             |
| 訪問者のファイルの保存                                        | [apps/playground の save-visitor-files](../../../../apps/playground/adr/save-visitor-files.md)                                                             |
| iOS と iPadOS の、タブが落とされた後の読み込み直しの知らせ    | [apps/playground の memory-reload-notice](../../../../apps/playground/adr/memory-reload-notice.md)                                                         |
| Go のビルドと、動かすコードの隔離                             | [packages/go-runtime の go-compiler-wasm](../../../../packages/go-runtime/adr/go-compiler-wasm.md)、[go-sandbox-origin](../../../adr/go-sandbox-origin.md) |
| シェルのペインと、外へのネットワーク                          | [shell-pane-with-unkernel](../../../adr/shell-pane-with-unkernel.md)                                                                                       |

## Interface

### 置くファイル

- この文書だけを置く。

### 動くチェック

- `pnpm exec textlint` と、docs のフックの `check-links.mjs` が、この文書を見る。

## Open Questions

### 未実装

- Alpine のシェル（[ペインと実行環境](#ペインと実行環境)）
- unkernel の Node の `npm install` における registry 応答の Edge キャッシュ（[origin と配信](#origin-と配信)）
