# ADR-0048: 実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する

## Status

承認（Decision 3 に 2 つの package を足す。Decision 5 に、実行環境の間のつなぎと、実行環境を登録する口と、登録する実行環境を足す）

## Context

実行環境と画面の間のインターフェースの形と、実行環境のモジュールの置き場と、実行環境の間のつなぎ方を決める必要がある。

- WebContainers の API を呼ぶコードを、1 つのモジュールに閉じる。実行環境と画面の間を、5 つの操作（ファイル、プロセス、ポートと URL、HTTP の記録、コンソールの記録）を持つインターフェースで分ける。
  - ADR-0033: [Node と npm の実行に WebContainers を採り、実行環境と画面の間をインターフェースで分ける](0033-webcontainers-for-node.md)
- HTTP の流れとコンソールの記録は、preload が、プレフィックスを付けた 1 行の JSON にして、プロセスの出力に出す。実行環境のモジュールが、記録の行を抜き出し、端末には、残りの出力を出す。
  - ADR-0054: [HTTP の流れとコンソールを preload とプレビューのスクリプトで記録し、記録の行は端末に出さない](0054-record-http-and-console-with-prefixed-lines.md)
- Go のコードは、ページのコンパイラの Web Worker でビルドし、sandbox の iframe の中の Web Worker で動かす。Go のサーバーのプレビューは、WebContainers の中の受け口を通る。Go の `database/sql` は、ページの PGlite に届く。
  - ADR-0085: [Go のコードを、Go のコンパイラとリンカの WASM でブラウザの中でビルドし、別の origin の sandbox の iframe の中の Web Worker で動かす](0085-go-with-compiler-wasm.md)
- シェルは、unkernel の Alpine で動かす。ゲストは、vsock と `vm.fetch` でページとつながり、9p でホストの fs を mount できる。
  - ADR-0086: [シェルのペインを、入れ済みの Alpine のイメージで unkernel で動かし、外への HTTP をページの fetch と、許したホストだけを取りに行く Worker で通す](0086-shell-pane-with-unkernel-and-fetch-routes.md)
- コードを動かすツールは、`/code/` の 1 つの画面にまとめ、1 つの React のツリーにする。画面のコードは `apps/playground/src/code/` に置く。
  - ADR-0046: [プレイグラウンドを Vite の React のアプリにし、コードを動かすツールを `/code/` の 1 つの画面にまとめ、使う実行環境を search params で選ぶ](0046-playground-code-screen-and-urls.md)
- #289 の試作では、実行環境の間のつなぎ（WebContainers の受け口とページの間の行、ファイルの同期、vsock の中継）を、全て画面の側に書いた。どれも、2 つの実行環境のインスタンスを受け取る処理で、React に依らない。
- React は、外部の store の購読を、`useSyncExternalStore` で書くよう勧めている。Effect の中で `setState` を呼んで値を写す形を、勧めていない。
  - 出典: [useSyncExternalStore（react.dev）](https://react.dev/reference/react/useSyncExternalStore)
  - 出典: [You Might Not Need an Effect（react.dev）](https://react.dev/learn/you-might-not-need-an-effect)
- package を切り出すのは、2 つ以上の消費者が実在するか、消費する側と別の理由で変わるときである。消費者が 1 つでも、自分のバージョン、自分のテスト、自分の理由で変わるものは、package にする。
  - [context/codebase.md](../../context/codebase.md#packages)
- `packages/ui` の Case は、表示に要る値を props で受け取る。`PreviewFrame` は iframe を作らず、呼ぶ側が作る。

## Decision

### 1. インターフェースを持つ単位

Node の実行環境だけが、5 つの操作のインターフェース（`NodeRuntime`）を持つ。  
SQL、Go、シェルの実行環境は、それぞれの小さいインターフェース（`SqlDatabase`、`GoRunner`、シェルの型）を持つ。

- SQL、Go、シェルに、使わない操作を実装させないためである。
- `GoRunner` は、HTTP のリクエストを受け、プログラムの Web Worker の `playhost` の関数に渡してレスポンスを返す操作を持つ（ADR-0085 の Decision 1）。
- store と関数が渡すデータは、シリアライズできる素の値だけにする。インターフェースの型に、`@webcontainer/api` の型を含めない。

### 2. 記録と操作の公開の形

- 記録（ファイルのツリー、プロセスの一覧、ポート、HTTP の記録、コンソールの記録）は、種類ごとに、`subscribe` と `getSnapshot` を持つ store で公開する。画面は、`useSyncExternalStore` で読む。
- プロセスの出力は、store にしない。今までの出力を返す `read` と、追加の出力を受ける `subscribe` で公開する。`read` と `subscribe` が返すのは、記録の行を除いた出力である。端末のエンジンは、`write` を呼んで出力を追加する、React の外のシステムのためである。
- ファイルの書き込みと、プロセスの起動は、関数で公開する。画面は、イベントハンドラから呼ぶ。
- 起動は、関数が返す Promise で待つ。画面は、`Suspense` と `use` で待つ。Promise は、React の外のモジュールが、埋め込みの ID ごとに 1 つ作って持つ。
- 実行環境を起動し直すときは、インスタンスを破棄し、新しいインスタンスを作る。React の外のモジュールが、起動の Promise を新しいものに替える。

型は、[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#noderuntime) にある。

### 3. モジュールの置き場

実行環境の処理は、実行環境ごとの package に置く。

- Node の実行環境の処理は、`@fukuemon/node-runtime`（`packages/node-runtime`）に置く。
- Go のコードを実行する処理は、`@fukuemon/go-runtime`（`packages/go-runtime`）に置く。
- PGlite で SQL を実行する処理は、`@fukuemon/sql-runtime`（`packages/sql-runtime`）に置く。
  - ADR-0053: [DB の記事は PGlite を使い、ページの 1 つの PGlite を SQL のペイン、Go、Node のコードで共有して IndexedDB に保存する](0053-pglite-database-in-playground.md)
- unkernel でシェルを動かす処理は、`@fukuemon/shell-runtime`（`packages/shell-runtime`）に置く。
- 実行環境を登録する口と、実行環境の間のつなぎ（Decision 5）は、`@fukuemon/runtime-bridge`（`packages/runtime-bridge`）に置く。`@fukuemon/runtime-bridge` は、ほかの 4 つの package のインターフェースの型に依存し、ほかの 4 つの package は `@fukuemon/runtime-bridge` に依存しない。
- `@fukuemon/node-runtime` と `@fukuemon/sql-runtime` は、互いに依存しない。Node のコードと PGlite の間は、`@fukuemon/runtime-bridge` がつなぐ。
- 5 つの package は、`@fukuemon/ui`、`@fukuemon/playground-project`、React に依存しない。型、store、関数だけを持つ。React のコンポーネントと、store を React で読む処理は、`apps/playground` に置く。
- 実行環境の中の Node が動かすスクリプトを束ねる Vite の plugin は、`@fukuemon/runtime-bridge` が export する（Decision 5）。`apps/playground` の `vite.config` は、plugin を登録するだけにする。package が、アプリのビルドの設定に依らないようにするためである。
- `@webcontainer/api` に依存するのは、`@fukuemon/node-runtime` だけにする。`apps/playground` の `package.json` には、`@webcontainer/api` を依存として書かない。
- リポジトリの中で、`@webcontainer/api` を import できるのは、`packages/node-runtime/src/webcontainer/` だけにする。Oxlint の `no-restricted-imports` で止める。
- `node-runtime/`（`packages/node-runtime/src/`）の直下と、`webcontainer/` の間も、型で分ける。WebContainers に依る処理は、`webcontainer/` に置く。
  - 動かせるかの判定、環境変数の組み立て、プレビューの iframe の属性
  - プレビューからのメッセージの origin の確認、実行環境の中の Node が動かすファイルを置く処理
  - 型は、[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#webcontainer-が実装する型) にある。
- `@fukuemon/node-runtime` が公開する起動の関数は 1 つにする。起動の Promise を埋め込みの ID ごとに持つ処理は、`apps/playground` の、コードの実行環境の画面のディレクトリ（`src/code/`）に置く。
- `apps/playground/src/` は、関心ごとのディレクトリで分ける。実装の種類のディレクトリ（`components/`、`hooks/`、`utils/`）を作らない。
- ディレクトリの間の import の向きは、Design Doc に書き、lint では止めない。

package にする理由は、実行環境の処理が React と `apps/playground` に依存せず、依存するライブラリのバージョンと、自分のテストで変わるためである。  
つなぎを package にする理由は、つなぎが 2 つの実行環境に依存し、画面に依存せず、行の形式と同期の規則を自分のテストで確認するためである。  
5 つの package を使うアプリは、`apps/playground` の 1 つだけである。

### 4. 画面の状態

- コードの実行環境の画面の状態は、props と Context で渡す。ツリーをまたぐ通知（`CustomEvent`）と、状態管理のライブラリは入れない。
- Context は 2 つにする。実行環境のインスタンスを渡す Context と、画面の選択の状態（選んだファイル、開いているタブ、選んだ HTTP のやり取り、下のペインのタブ）を渡す Context である。
- 実行環境を読んで props に変換するコンポーネントを、ペインごとに 1 つ作り、ページのレイアウトの直下に置く。`packages/ui` の Case と、表示のコンポーネントは、実行環境の型を import しない。
- `Suspense` の境界は、ペインごとに置く。
- タブで切り替えるペイン（端末、コンソール、HTTP の一覧、プレビュー）は、`Activity` で包む。記録は、隠している間も store が持ち、件数に上限を置く。

### 5. 実行環境の間のつなぎ

実行環境の間の要求は、全てページが中継する。
実行環境どうしは、直接つながない。
つなぎの処理は、`@fukuemon/runtime-bridge` に置く。
画面は、選んだ実行環境のインスタンスを、`@fukuemon/runtime-bridge` の登録する口に登録する。
つなぎは、両方の実行環境が登録された組だけを張る。
加えて、`node` か `go` を選んだときは、SQL の実行環境のインスタンスも登録する。
PGlite の読み込みは、ADR-0053 の Decision 1 の読み込む時期まで遅らせる。
`go` を選んだときに起動する `node` も登録する。

| つなぎ                             | つなぎ方                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ブラウザのペインから Go のサーバー | WebContainers の中の受け口（bridge）が、HTTP のリクエストを 1 行にして標準出力に出す。ページは `GoRunner` の HTTP の操作に渡し、レスポンスを bridge の標準入力に 1 行で返す                                                                                                                                                              |
| Go から PGlite                     | `playhost` の driver が `postMessage` で SQL を送り、ページが `SqlDatabase` で実行する（ADR-0085 の Decision 1）                                                                                                                                                                                                                         |
| Node から PGlite                   | Node のコードの `pg` が、Unix ドメインソケットで WebContainers の中の DB の中継のプロセスにつなぐ。中継のプロセスは、Postgres のワイヤプロトコルのメッセージを 1 行にして標準出力に出す。ページは、`@fukuemon/sql-runtime` のワイヤプロトコルを受ける操作で実行し、応答を中継のプロセスの標準入力に 1 行で返す（ADR-0053 の Decision 2） |
| IDE のファイルとシェル             | WebContainers の fs を正とし、ページが unkernel の `MemoryFs` に写し、ゲストの `/mnt/ide` に 9p で mount する                                                                                                                                                                                                                            |
| シェルから WebContainers           | ゲストが受けた TCP を vsock でページに渡し、WebContainers の中の中継のスクリプト（relay）が、WebContainers のポートにつなぐ                                                                                                                                                                                                              |
| WebContainers からシェル           | WebContainers の中の HTTP の受け口（vmbridge）が受けたリクエストを、ページが `vm.fetch` でゲストに送る                                                                                                                                                                                                                                   |

- ファイルの同期は、両方の向きに、内容が変わったファイルだけを書く。同じファイルが両方で変わったときは、WebContainers の fs の内容を採る。`node_modules` とドットで始まるパスは写さない。ゲストの中の Node のツールは、ゲストで入れる。
- WebContainers とシェルの間で中継するのは、HTTP の要求だけにする。シェルから WebContainers へは、relay がゲストの HTTP の接続を TCP のまま運ぶ。WebContainers からシェルへは、vmbridge が HTTP のリクエストを 1 つずつ運ぶ。vite の HMR の WebSocket は対象にしない。
- ゲストで IDE のファイルを watch することは、対象にしない。ゲストの inotify は、ホスト側の変更で発火しないためである。
- bridge、relay、vmbridge と、DB の中継のスクリプトは、`@fukuemon/runtime-bridge` が自分の Vite の plugin で束ねる。
  WebContainers の fs では、訪問者の作業ディレクトリの外に置く（ADR-0052）。行の形式は、ADR-0054 の記録の行と同じく、プレフィックスを付けた 1 行にする。

理由は、つなぎが 2 つの実行環境のインスタンスに依り、画面に依らないためである。
#289 の試作で、表の 6 行のうち Node から PGlite を除く 5 行のつなぎを動かした（ADR-0085 の Verification と、この ADR の Verification）。
Node から PGlite へのつなぎは、別の試作で、自前の中継と `@electric-sql/pglite-socket` の両方の形を動かした（Verification）。

## Verification

#289 の試作で、1 つのページに WebContainers と unkernel 0.2.0 を並べ、Playwright の Chromium（headless）で動かした（Apple M2、localhost の配信）。

- WebContainers の fs からゲストへの同期は 706〜716 ミリ秒、ゲストから WebContainers の fs へは 8〜15 ミリ秒だった（各 5 回）。
- ゲストの `inotifywait` は、ホスト側の変更で発火しなかった。
- ゲストの curl で、WebContainers の vite と Go の API の応答を受けた。
- WebContainers の中の `http.get` とブラウザのペインで、ゲストの vite の応答を受けた。
- ブラウザのペインから Go のサーバーへのつなぎと、Go から PGlite へのつなぎの結果は、ADR-0085 の Verification にある。

### Node から PGlite へのつなぎ

1 つのページに WebContainers 1.6.4 と PGlite 0.5.16 を置き、Playwright の Chromium（headless）で動かした（Apple M2、localhost の配信）。
WebContainers の中の `pg` 8.16.3 から、`/tmp/.s.PGSQL.5432` に接続した。
ページは 1 つのキューを持ち、応答の最後の `ReadyForQuery` がトランザクションの外を示すまで、同じ接続の要求だけを通した。

| 観点                                                        | 自前の中継                                           | `pglite-socket` |
| ----------------------------------------------------------- | ---------------------------------------------------- | --------------- |
| 開始のメッセージを 1 バイトずつ書いたとき                   | `AuthenticationOk` を返した                          | 同じ            |
| `SSLRequest`                                                | `N` を返した                                         | 同じ            |
| `CancelRequest`                                             | ページに渡さず、応答は 0 バイト                      | 同じ            |
| `Pool`（max 3）で 60 件のパラメータ付きのクエリを並べたとき | 全て正しい結果                                       | 同じ            |
| ページが標準入力に書いた行のエコー                          | プレフィックスの無い行として捨てた                   | 同じ            |
| `select 1` の 1 回（100 回の平均）                          | 0.42〜0.86 ms                                        | 0.46 ms         |
| パラメータ付きの 1 回（100 回の平均）                       | 0.77〜1.19 ms                                        | 1.52 ms         |
| 5 MB の結果                                                 | 450〜536 ms                                          | 450 ms          |
| Node のトランザクションの途中の、SQL のペインの要求         | COMMIT まで待ち、COMMIT の後の行を返した             | 同じ            |
| トランザクションの途中でソケットを閉じたとき                | ページが `Sync` と `ROLLBACK` を流し、キューを空けた | 同じ            |
| WebContainers の中の `npm install`                          | 約 2 秒（`pg` だけ）                                 | 約 6.8 秒       |

- `pg` は、接続を閉じる前に `Terminate` を送る。PGlite の `execProtocolRaw` は、`Terminate` に 0 バイトを返し、`ReadyForQuery` を返さない。そのため、ページは `Terminate` を PGlite に渡さない。
- `Pool` の複数の接続は、PGlite の 1 つのセッションを共有する。`ReadyForQuery` までキューを持つので、ほかの接続のメッセージが、拡張クエリの途中に入らなかった。

## Considered Options

インターフェースを持つ単位の選択肢は次のとおり。

| 選択肢                                                                  | 強み                                        | 弱み                                              |
| ----------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------- |
| **採用:** Node だけが 5 つの操作を持ち、SQL、Go、シェルは小さい型を持つ | SQL、Go、シェルに、使わない操作を実装しない | インターフェースが 4 つになる                     |
| 全ての実行環境が、同じ 1 つのインターフェースを実装する                 | 画面のコードが、実行環境に依らない          | SQL、Go、シェルは、5 つの操作の大半を空で実装する |

store を分ける単位の選択肢は次のとおり。

| 選択肢                                              | 強み                                                            | 弱み                                                                       |
| --------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **採用:** 記録の種類ごとに store を分ける           | HTTP の記録が増えても、ファイルのツリーのペインは再描画されない | store が 5 つになる                                                        |
| 実行環境の全体を 1 つの store にし、selector で読む | store が 1 つで済む                                             | selector の結果の参照を保つ処理が要る                                      |
| store を作らず、イベントを React の reducer に送る  | 実行環境の側が小さい                                            | Effect の中で購読して `setState` を呼ぶ形になる                            |
| プロセスの出力も、文字列の store にする             | 読み方が 1 つになる                                             | 出力のたびに、全体の文字列を作り直す。端末のエンジンが、差分を自分で求める |

モジュールの置き場の選択肢は次のとおり。

| 選択肢                                                            | 強み                                                                                                                          | 弱み                                                                                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **採用:** 実行環境ごとに package にする                           | 画面のコードが `@webcontainer/api` を import できないことを、package の依存で保てる。実行環境ごとに、依存とテストを分けられる | package が 4 つ増える。package を使うアプリは `apps/playground` の 1 つで、型を変えるときに、package とアプリの両方を直す |
| SQL の処理だけを package にする                                   | package が 1 つで済む                                                                                                         | `@webcontainer/api` を import できる範囲を守る手段が、lint だけになる                                                     |
| 1 つの package にまとめ、エントリーポイントを実行環境ごとに分ける | package が 1 つで済む                                                                                                         | WebContainers、PGlite、Go のコンパイラ、unkernel の依存が、1 つの package に入る                                          |
| `apps/playground/src/` に置く                                     | package が増えない                                                                                                            | 境界を守る手段が、lint だけになる。実行環境の中の Node が動かすファイルの tsconfig を、アプリの中で分ける                 |

実行環境を起動し直すときの形の選択肢は次のとおり。

| 選択肢                                      | 強み                                       | 弱み                                             |
| ------------------------------------------- | ------------------------------------------ | ------------------------------------------------ |
| **採用:** インスタンスを作り直す            | 古い記録と購読が、インスタンスごと無くなる | Context の値が変わり、全てのペインが再描画される |
| インスタンスを保ち、中の store を初期化する | Context の値が変わらない                   | 全ての store に、初期化の処理が要る              |

Context の分け方の選択肢は次のとおり。

| 選択肢                                          | 強み                                                               | 弱み                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| **採用:** 実行環境と、選択の状態の 2 つに分ける | 選択が変わっても、実行環境だけを読むコンポーネントは再描画されない | Context が 2 つになる                                        |
| 1 つにする                                      | 書く量が少ない                                                     | 選択が変わるたびに、Context を読む全てのペインが再描画される |
| Context を使わず、props で渡す                  | 依存が全て見える                                                   | レイアウトのコンポーネントが、使わない props を中継する      |

Node から PGlite へのつなぎの、中継のプロセスの形の選択肢は次のとおり。

| 選択肢                                                                                                     | 強み                                                                                | 弱み                                                                                                         |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **採用:** 中継のプロセスが、ワイヤプロトコルのメッセージを 1 行にしてページに渡す                          | 中継のプロセスが PGlite を持たず、依存が少ない                                      | メッセージの組み直し、`SSLRequest` と `CancelRequest` の扱い、接続の区別を自前で持つ                         |
| 中継のプロセスに `@electric-sql/pglite-socket` を使い、PGlite の代わりに標準入出力へ流すオブジェクトを渡す | メッセージの組み直し、`SSLRequest`、`CancelRequest`、接続ごとのキューを作らずに済む | `pglite-socket` と、その依存の PGlite を WebContainers に入れる。試作では、`npm install` に約 6.8 秒かかった |
| 中継のプロセスが SQL の文字列にし、`SqlDatabase` で実行して結果をワイヤプロトコルに組み直す                | `SqlDatabase` を変えずに済む                                                        | 拡張クエリ（`Parse`、`Bind`）と型の変換を自前で持ち、`pg` と同じ動きにならない                               |

実行環境の間のつなぎの置き場の選択肢は次のとおり。

| 選択肢                                                                           | 強み                                                                                              | 弱み                                                                                                               |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **採用:** 束ねる package（`@fukuemon/runtime-bridge`）を足し、つなぎをそこに置く | つなぎを React と画面から離し、package のテストで確認できる。画面の側に、つなぎの処理が溜まらない | package が 1 つ増える。つなぎに要る共通の型（ファイルの読み書きと watch、HTTP の行の受け渡し、TCP の中継）を決める |
| 実行環境の package を残し、つなぎを画面の側（`apps/playground/src/code/`）に置く | package の変更が少ない。試作と同じ置き場で、移すだけで済む                                        | つなぎのテストが、アプリの中のテストになる。画面のコードが、WebContainers のプロセスの入出力を扱う                 |
| unkernel などの 1 つの実行環境に置き換え、つなぎを無くす                         | 本物の `localhost` で通信でき、つなぎが要らない                                                   | 起動の時間と配る量が増える。今の実行環境と記事の埋め込みの移行が大きい                                             |

シェルとつなぐ範囲の選択肢は次のとおり。

| 選択肢                                                          | 強み                     | 弱み                                                                  |
| --------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------- |
| **採用:** HTTP の要求だけを中継する                             | 試作で両方の向きが通った | vite の HMR の WebSocket が通らない                                   |
| WebContainers からシェルへも生の TCP を中継し、WebSocket も通す | HMR が通る               | 試作で WebContainers の中の `http.get` が失敗し、原因が分かっていない |
| WebContainers からシェルへの向きを作らない                      | 作るものが少ない         | WebContainers の中のコードから、ゲストのサーバーを呼べない            |

## Consequences

### Positive

- 画面のコードは、実行環境を差し替えても変わらない。
- 画面は、Effect の中で `setState` を呼ばずに、記録を読む。

### Negative

- package が 5 つ増える。package を使うアプリは `apps/playground` の 1 つなので、インターフェースの型を変えるときは、package とアプリの両方を直す。
- `node-runtime/` の直下と `webcontainer/` の間の境界は、package の依存では守れない。`@webcontainer/api` の import は lint で止める。そのほかの import の向きは、Design Doc に書き、lint では止めない。
- 実行環境の中の Node が動かすファイルと、DB の中継のプロセスは、実行環境が Node のプロセスを動かすことを前提にしている。Node のプロセスを持たない実行環境に差し替えるときは、`webcontainer/` に加えて、この 2 つも直す。
- 記録の読み方が、store と、プロセスの出力の 2 つになる。
- 上限を超えた古い記録は、消える。
- 実行環境の間の要求は、全てページを通る。実行環境を足すときは、`@fukuemon/runtime-bridge` につなぎを足す。
