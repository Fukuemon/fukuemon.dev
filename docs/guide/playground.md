---
type: guide
title: プレイグラウンドの仕組み
description: ブラウザ内で動く Node と SQL の実行環境、起動の流れ、プレビューのリクエストの中継、保存の流れ、未実装の範囲
---

# プレイグラウンドの仕組み

訪問者のコードは訪問者のブラウザの中で動く。  
Cloudflare はファイルを配るだけである。  
1 つの画面に、エディタ、Node と React、ログ、ターミナル、SQL、ブラウザ（プレビュー）のペインを並べ、ブラウザの中で unkernel と PGlite がコードを動かす。  
計画にある Go と Alpine のシェルのペインは未実装である（[ほかの言語と、まだ無いもの](#ほかの言語とまだ無いもの)）。

このページは `develop` のコードの説明である。  
本番の配信状況は [インフラの構成](infrastructure.md) に、全体の構成は [fukuemon.dev Design Doc](../design/DesignDoc.md#architecture) にある。  
画面の設計は [プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md) に、各実行環境の型と store は [Node](../../packages/node-runtime/DesignDoc.md)、[SQL](../../packages/sql-runtime/DesignDoc.md)、[Go](../../packages/go-runtime/DesignDoc.md) の Design Doc にある。

## 全体の構成

動いている構成要素は次のとおり。

| 名前             | 役割                                                         | 動く場所                              |
| ---------------- | ------------------------------------------------------------ | ------------------------------------- |
| `play`           | エディタ、ログ、ターミナル、SQL の画面                       | ブラウザ                              |
| unkernel         | ブラウザの中で動く小さな Linux。Node と npm を動かす         | ブラウザ                              |
| `runtime-images` | unkernel が起動に使うイメージとカーネルを R2 から返す Worker | Cloudflare                            |
| `preview`        | 教材のアプリの画面を出すための、中継ページと Service Worker  | 配るのは Cloudflare、動くのはブラウザ |

画面のターミナルは unkernel の中の `/bin/sh` である。  
`runtime-images` は起動用のファイルを返す Worker で、ターミナルの画面ではない。

3 つの本番のホスト名と、配るものは次のとおり。  
開発環境と本番環境の配信状況は [インフラの構成](infrastructure.md) と [デプロイ・apply 条件とシークレット](../../context/operations/deploy.md#deployment-conditions) にある。

| ホスト名                      | 配るものと用途                                                                   | レスポンスヘッダ                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `play.fukuemon.dev`           | コードの実行環境のページ、JS、WASM（Worker `fukuemon-dev-play` の静的アセット）  | `/code/*` に COOP、COEP、CORP。DB の Web Worker のスクリプトの `/assets/pglite-worker-*` に COEP |
| `runtime-images.fukuemon.dev` | `/images/` 配下から unkernel の Node のイメージとカーネル（R2 バケットから読む） | CORS                                                                                             |
| `preview.fukuemon.dev`        | unkernel の Node のプレビューの中継ページと Service Worker                       | COEP、CORP、中継ページに `frame-ancestors`                                                       |

- ADR: [cross-origin-isolation-scope](../adr/cross-origin-isolation-scope.md)
- apps/playground の ADR: [code-screen-and-runtimes](../../apps/playground/adr/code-screen-and-runtimes.md)
- ADR: [shell-pane-with-unkernel](../adr/shell-pane-with-unkernel.md)
- packages/node-runtime の ADR: [preview-on-sibling-origin](../../packages/node-runtime/adr/preview-on-sibling-origin.md)

2 つの Worker の設計は [実行環境のイメージの配信](../../apps/runtime-images/DesignDoc.md) と [プレビューの中継](../../apps/preview/DesignDoc.md) にある。  
表の 3 つのほかに、記事のサイト（`fukuemon.dev`）とドキュメントサイト（`docs.fukuemon.dev`）の Worker があり、5 つの Worker の構成は [インフラの構成](infrastructure.md#インフラ構成) にある。

現在動いているペインごとに、動く環境、origin、保存先は次のとおり。

| ペイン        | 動く環境                                              | origin              | 保存先                                                                     |
| ------------- | ----------------------------------------------------- | ------------------- | -------------------------------------------------------------------------- |
| エディタ      | ページ                                                | `play.fukuemon.dev` | 起動まではファイルの表、起動後は作業ディレクトリ。IndexedDB に保存する     |
| Node と React | unkernel                                              | `play.fukuemon.dev` | Node の作業ディレクトリ                                                    |
| ログ          | ページで `npm install` と起動コマンドの出力を表示する | `play.fukuemon.dev` | メモリだけ                                                                 |
| ターミナル    | Node の実行環境のシェル（unkernel の中の `/bin/sh`）  | `play.fukuemon.dev` | Node の作業ディレクトリ                                                    |
| SQL           | ページの Web Worker の PGlite。Node のコードと共有    | `play.fukuemon.dev` | IndexedDB の PGlite の DB（デフォルトと `sql` のプロジェクトは保存しない） |
| ブラウザ      | ページの iframe                                       | 開く URL による     | なし                                                                       |

実行環境の間のリクエストは、全てページの `@fukuemon/runtime-bridge` が中継し、実行環境どうしは直接接続しない。  
現在動いている接続は Node のコードから PGlite への DB 接続である。  
Node のコードの `pg` が Unix ドメインソケットで DB の中継プロセスに接続し、中継プロセスがワイヤプロトコルのメッセージを 1 行にしてページに渡す。  
ページは `@fukuemon/sql-runtime` で PGlite へ実行する。  
SQL のペインと Node のコードから PGlite へのリクエストは、ページの 1 つのキューに通して 1 つずつ渡し、トランザクションの途中は同じ接続のリクエストだけを通す。  
中継の詳しい構成は [実行環境のブリッジの Design Doc](../../packages/runtime-bridge/DesignDoc.md#structure-and-flow) にある。

- ADR: [shared-pglite](../adr/shared-pglite.md)
- ADR: [runtime-packages-and-bridge](../adr/runtime-packages-and-bridge.md)

## 起動の流れ

次の図は、ページを開いてから教材のサーバーが動いてプレビューを開くまでの 8 つの段階を示す。

![起動の流れ。ページを開いてから、教材のサーバーが動きプレビューを開くまでの 8 つの段階](diagrams/playground-boot.drawio.svg)

ページを開くと、プロジェクトを読み込み（記事のプロジェクトでは JSON の取得）、その完了後に、IndexedDB に保存したファイルを読む。

トップレベル（単独のページ）を開くと、`node` か `go`（ペインは未実装）を選んでいれば Node の実行環境を起動する。  
SQL のパネルだけを出すときは Node を起動せず、PGlite を読み込んでテーブルの一覧と ER 図を読む。  
Node と併用するときの PGlite は、SQL を実行するか Node のコードが初めて DB に接続したときに読み込む。  
DB を新しく作ったときは、[初期データの SQL](../../packages/sql-runtime/DesignDoc.md) を実行する。

- apps/playground の ADR: [pglite-load-timing](../../apps/playground/adr/pglite-load-timing.md)

記事の埋め込み枠では、① の後で止まり、起動を始めるまでイメージを取得しない。  
埋め込み枠を開いたときは対応の判定（`RuntimeBackend.isSupported`）だけを呼ぶ。  
② へ進むきっかけは次のとおり。

- エディタの中を押すか文字を入力する（バーからペインを開いてフォーカスを移しただけでは起動しない）
- 「実行」を押す
- ターミナルへ入力する
- 「実行環境を再起動」を押す

起動前と起動中の編集は記事の埋め込み枠に限られ、起動前の SQL のペインは Node を起動せずに使える。

起動コマンドを自動で実行するのは、保存したファイルが無い単独のページを開いたときと、単独のページで「初期の状態に戻す」を確定したときだけである。  
記事の埋め込み枠、再訪、再起動後は、「実行」を押すまで起動コマンドを動かさない。

- apps/playground の ADR: [node-runtime-boot](../../apps/playground/adr/node-runtime-boot.md)
- apps/playground の ADR: [restart-with-current-files](../../apps/playground/adr/restart-with-current-files.md)

図の ② から ⑧ までの処理とコードの配置先は次のとおり。

- ② `runtime-images` から起点の `node/<material-id>.json` を読む（`packages/node-runtime/src/unkernel/index.ts`）。
- ③ カーネルを読む。読み取り専用の 2 つのディスク（全教材で共有する OS と、教材ごとの `node_modules`）は、要る分だけ読む（`kernel.ts`）。ほかに書き込みを受ける OPFS の永続ディスクがある。
  - packages/node-runtime の ADR: [node-runtime-with-unkernel](../../packages/node-runtime/adr/node-runtime-with-unkernel.md)
- ④ Web Worker の中で unkernel が小さな Linux を起動する（`kernel.ts`）。
- ⑤ `node_modules` のディスクを overlay で重ね、コードを `/work` に書く（`backend.ts`）。
- ⑥ 依存がそろわないとき、`package.json` に `overrides` か `workspaces` があるとき、または退避先のディレクトリが残っているときだけ `npm install --ignore-scripts` を実行する。  
  退避先は、npm がパッケージを入れ替える間に `node_modules` か `node_modules/@<scope>` の直下へ移す `.<名前>-<英数字 8 文字>` のディレクトリを指す。
  - npm の registry にあるパッケージは実行時に取得できる。
  - サンプルに入っているパッケージはイメージに入れて配るため、依存を変えていないサンプルは `npm install` を省いて起動できる。
- ⑦ 起動コマンドを実行する。
- ⑧ 待ち受けポートを 250 ms ごとに読んで検出したら、プレビューを開く（`ports.ts`）。

起動の途中で起きる画面の状態の分岐は次のとおり。  
画面の状態の扱いと細部は [プレイグラウンドの Design Doc の起動から実行まで](../../apps/playground/DesignDoc.md#起動から実行まで) と [画面仕様書](../screens/playground/playground-code.md) にある。

- プロジェクトの JSON を読めないときは、エラーと一覧へのリンクを表示して止まる。
- Node の実行環境を起動できないときは、単独のページでは初期ファイルを読み取り専用で表示し、記事の埋め込み枠では起動中の書き換えを残して編集と保存を続け、理由を表示する。
  - apps/playground の ADR: [unrestricted-shell](../../apps/playground/adr/unrestricted-shell.md)
- 起動中に編集したときは、最新のファイルを起動後の実行環境へ書き込む。
- `npm install` に失敗したときは、失敗と再起動の案内を表示する。
- 同じ教材を別のタブで開いていて OPFS ディスクのロックを取れないときは、ディスクを付けずに起動する。
- 起動コマンドの実行中は、プレビューの画面が出るまで起動の 3 段階を重ねて表示する。画面が出る前に起動コマンドが終わるか始められないときは、起動の失敗を表示する。

## プレビューのリクエストの流れ

次の図は、プレビューの画面から教材のアプリのサーバーへリクエストが届き、レスポンスが戻るまでの流れを示す。

![プレビューのリクエストの流れ。教材のアプリの画面が Linux の中のサーバーに届くまで](diagrams/playground-preview.drawio.svg)

Linux の中の教材のサーバーには、ブラウザの iframe から直接接続できない。  
そのため、① プレビューの画面からのリクエストを Service Worker が受け、② 中継ページへ渡す。  
③ 中継ページが `postMessage` でツールページへ送り、④ ツールページが `vm.connect` の上の HTTP/1.1 で教材のサーバーへ渡す。  
レスポンスは同じ経路を逆に戻る。  
`/__uk/` 配下のこの往復はブラウザの中で終わり、インターネットに出ない（外部のリソースを読むリクエストは外に出る）。

`preview` を `play` と別の origin にしたのは、教材のアプリがエディタの画面と保存したファイルを操作できないようにするため。  
同じサイトのサブドメインにしたのは、別のサイトの iframe では保存と Service Worker に制限を受ける恐れがあるためである。

- packages/node-runtime の ADR: [preview-on-sibling-origin](../../packages/node-runtime/adr/preview-on-sibling-origin.md)

中継の詳細とメッセージの取り決めは [プレビューの中継](../../apps/preview/DesignDoc.md) に、ツールページからの HTTP/1.1 リクエストと Cookie の扱いは [Node の実行環境の Design Doc の HTTP のリクエストと Cookie](../../packages/node-runtime/DesignDoc.md#http-のリクエストと-cookie) にある。

## 保存の流れ

コードの実行環境は、訪問者のブラウザの IndexedDB にファイルと DB を保存し、`localStorage` に DB を書き換えた印を置く。  
iOS と iPadOS では、`sessionStorage` に読み込み直しを見分ける印を置く。  
状態はどれも `play.fukuemon.dev` の origin にあり、同じ origin のほかのツールのページも読める。

- ADR: [playground-origin-boundary](../adr/playground-origin-boundary.md)

| 状態                     | 置き場                                                | 書く処理                                                                          |
| ------------------------ | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| 訪問者のファイル         | IndexedDB（ツールの名前と教材の ID の組ごと）         | 起動まではファイルの表、起動後は作業ディレクトリを自動保存と手動保存で書く        |
| DB                       | IndexedDB（埋め込み ID ごとの PGlite の `idb://` DB） | SQL のペインと Node の `pg` が書く。デフォルトと `sql` のプロジェクトは保存しない |
| DB を書き換えた印        | `localStorage`（埋め込み ID ごとの 2 つのキー）       | 保存する DB の書き換えの有無を記録する                                            |
| 読み込み直しを見分ける印 | タブごとの `sessionStorage`（保存のキーごと）         | iOS と iPadOS でタブが落とされた後の読み込み直しを判定する                        |

- apps/playground の ADR: [memory-reload-notice](../../apps/playground/adr/memory-reload-notice.md)

保存、再訪、初期化の流れは次のとおり。  
保存の細部と `localStorage` の印の扱いは [プレイグラウンドの Design Doc の保存](../../apps/playground/DesignDoc.md#保存) にある。

1. 訪問者のファイルは、`play.fukuemon.dev` の IndexedDB に、ツールの名前と教材の ID の組をキーにして保存する。
2. 変更の通知から 500 ms 後に作業ディレクトリを読んで保存し、通知が続いても 2 秒以内に保存する。Command+S、Ctrl+S、「保存」ボタンでもすぐ保存する。
3. 保存したファイルが無い訪問では、訪問者が操作する前の変更は保存しない。
4. `node_modules`、ビルドの出力、`.env` などのシークレットのファイルは保存しない。
5. 保存の上限は 1,000 ファイルと合計 10 MB で、1 MB を超えるファイルは保存しない。
6. 再訪では保存したファイルで起動し、起動コマンドは「実行」を押すまで動かさない。
   - apps/playground の ADR: [save-visitor-files](../../apps/playground/adr/save-visitor-files.md)
7. DB を使う教材の DB は、教材ごとに IndexedDB に残る。デフォルトと `sql` のプロジェクトは保存しない。
   - ADR: [shared-pglite](../adr/shared-pglite.md)
8. 「初期の状態に戻す」を確定すると、保存したファイルと DB を消す。SQL だけの画面で DB を書き換えていないときは、DB を消さない。

## ほかの言語と、まだ無いもの

Node と SQL は使えるが、Go は画面に無く、Alpine のシェルは未実装である。

| ペイン          | 今の状態             | 動かすもの                                                                  |
| --------------- | -------------------- | --------------------------------------------------------------------------- |
| Node            | 使える               | unkernel                                                                    |
| SQL             | 使える               | PGlite（ブラウザで動く PostgreSQL）。unkernel は使わない                    |
| Go              | 画面に無い（未実装） | パッケージ（`@fukuemon/go-runtime`）はあり Yaegi（Go のインタプリタ）で動く |
| Alpine のシェル | 未実装               | 計画では unkernel                                                           |

`runtimes=shell` だけを指定したときは `node` と `sql` を選んだ扱いになり、シェルは出ない。

現在未実装の機能と構成要素は次のとおり。

- Go のペインと `go-sandbox.fukuemon.dev`
  - `apps/playground` は `@fukuemon/go-runtime` に依存していない。`go-sandbox.fukuemon.dev` は Worker も custom domain も無く、コンパイラの WASM への移行も未定である。
  - 計画では、ページ（`play.fukuemon.dev`）のコンパイラの Web Worker で Go のコンパイラとリンカの WASM を使ってビルドする。実行は別の origin の `go-sandbox.fukuemon.dev` の sandbox の iframe 内の Web Worker で行い、iframe には CSP、COEP、CORP を付ける。
  - Go の Web Worker は opaque な origin のため DB を開けず、ページの PGlite を通す計画である。
  - packages/go-runtime の ADR: [go-compiler-wasm](../../packages/go-runtime/adr/go-compiler-wasm.md)
  - ADR: [go-sandbox-origin](../adr/go-sandbox-origin.md)
- Alpine のシェルのペイン、`packages/shell-runtime/`、VM の持続ディスク
  - 現在 `packages/shell-runtime/`、シェルのペイン、VM の持続ディスクは無い。
  - 計画では unkernel の Alpine を Web Worker で動かし、開いたときに SDK、カーネル、distro イメージを読み込んで `createKernel` で起動する。IndexedDB に VM の持続ディスクを持つ。
  - ADR: [shell-pane-with-unkernel](../adr/shell-pane-with-unkernel.md)
  - ADR: [ide-and-shell-bridge](../adr/ide-and-shell-bridge.md)
- `runtime-images` の `/fetch/` の中継と `fetchRoutes`
  - 計画では、`runtime-images` の `/fetch/<ホスト>/<パス>` で `dl-cdn.alpinelinux.org` への平文の GET と HEAD を中継する。`/fetch/` は、ほかのホスト、`https://` の URL、`POST` を断る。
  - 現在 `apps/runtime-images` は `/images/` だけを返し、`/fetch/` は無い。
  - シェルのペイン向けの宛先（`dl-cdn.alpinelinux.org`）も、`createKernel` の `net.backend.routes` に無い。

Node の実行環境では、実行時にゲストから届く先は npm の registry（`registry.npmjs.org`）だけである。  
サンプルに入っているパッケージはイメージに入れて配る。  
訪問者は npm の registry にあるパッケージを、`package.json` への追記かターミナルの `npm install` で追加できる（[Node の実行環境の Design Doc](../../packages/node-runtime/DesignDoc.md#unkernel-の実装)）。  
git や URL を指定した依存など、registry 以外のホストからの取得は失敗する。

パッケージを追加すると、訪問者のブラウザが npm の registry（`registry.npmjs.org`）に直接接続する。  
このとき、IP アドレス、ブラウザの情報、取得するパッケージ名などが、米国にある npm のサーバーに届く。  
送信された情報の扱いは [npm の Privacy](https://docs.npmjs.com/policies/privacy) にある。  
npm の registry への接続と送信される情報の説明は、プレイグラウンドの画面には表示していない。
