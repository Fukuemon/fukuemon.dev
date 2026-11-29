# ADR-0085: Go のコードを、Go のコンパイラとリンカの WASM でブラウザの中でビルドし、別の origin の sandbox の iframe の中の Web Worker で動かす

## Status

承認（Decision 1 の、プレビューから Go のサーバーへのつなぎ方を、ADR-0048 の Decision 5 に移す）

## Context

訪問者が書き換えた Go のコードを動かす方式と、動かすコードをページから隔離する形を決める必要がある。  
Go の HTTP サーバーをプレビューにつなぐこと、PGlite の DB に `database/sql` で接続することを対象にする。

- 訪問者のコードは訪問者のブラウザの中だけで動かし、サイトのサーバーに送らない。
  - ADR-0008: [読者の identity を前提とする機能を作らず、バックエンドを持たない](0008-no-reader-identity.md)
- Node と npm の実行は、WebContainers で行う。
  - ADR-0033: [Node と npm の実行に WebContainers を採り、実行環境と画面の間をインターフェースで分ける](0033-webcontainers-for-node.md)
- 訪問者が書いたコードを動かすツールは、プレイグラウンドのサブドメイン `play.fukuemon.dev` に置く。
  - ADR-0034: [cross-origin isolation のヘッダを、プレイグラウンドのコードの実行環境のパスと、それを埋め込む記事の URL にだけ返す](0034-playground-origin-and-embedding.md)
- プレイグラウンドでは、訪問者が動かしたコードが、同じ origin に保存した図とスライドにアクセスできることを受け入れる。条件は、他人が用意したコードを、訪問者の操作なしに動かさないことである。
  - ADR-0031: [サブドメインに分ける規則を決め、1 つのアプリを 1 つの Worker とホスト名に割り当てる](0031-subdomains-and-workers.md)
- AI のエージェントが呼ぶ、Go を実行する操作とテストを実行する操作は、ページが確認を出さない。前提は、動かすコードが、ページの `localStorage` と IndexedDB を読み書きできないことである。
  - ADR-0045: [AI のエージェントからの操作は、ツールごとに 7 日のあいだ保存するスイッチで許可し、消す操作と全体を置き換える操作はページが確認を出す](0045-ai-operations-permission-and-confirmation.md)
  - ADR-0063: [AI のエージェントからの操作を、SQL だけを動かすツールと Go を動かすツールにも公開し、PGlite と Go のコンパイラを操作が呼ばれたときにも読み込む](0063-ai-operations-for-sql-and-go.md)
- Yaegi 0.16.3 のインタプリタは、`iter` を import できず、関数を引数に取るジェネリックな関数の一部で型の推論に失敗する。#34 の試作で、Node の上で確認した。
- #34 の試作の Yaegi の WASM は、brotli で 5.78 MB だった。#289 の前の試作で、Yaegi で Go のコードを直してから起動し直すまでは 0.03 秒だった。
- Go 1.26.4 の `cmd/compile` と `cmd/link` は、`GOOS=js GOARCH=wasm` でビルドできる。js/wasm の `net` は、同じプロセスの中だけで通信する偽のネットワークを持ち、`net/http` のクライアントは実行している環境の `fetch` を呼ぶ。
  - 出典: [net/net_fake.go](https://github.com/golang/go/blob/go1.26.4/src/net/net_fake.go)
  - 出典: [net/http/roundtrip_js.go](https://github.com/golang/go/blob/go1.26.4/src/net/http/roundtrip_js.go)
- コンパイルした Go のコードは `syscall/js` を呼べる。Web Worker の中から、`fetch`、`XMLHttpRequest`、`WebSocket`、`EventSource`、IndexedDB に届く。classic の Web Worker では、`importScripts` にも届く。
- `sandbox` 属性に `allow-same-origin` を付けない iframe は、opaque な origin になる。
  - 出典: [HTML Standard: The iframe element](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-sandbox)
- iframe の中で blob の URL から作った Web Worker は、iframe の文書の CSP に従った。#289 の試作の Chromium で確認した（Verification）。

## Decision

### 1. ビルドと実行

訪問者の Go のコードは、Go 1.26.4 の `cmd/compile` と `cmd/link` を js/wasm にした WASM で、ブラウザの中でコンパイルとリンクする。  
できた WASM は、Web Worker で動かす。  
言語と標準ライブラリが手元の Go と同じになり、Yaegi で動かなかった `iter` とジェネリックな関数が動くためである。

- Go のコードは、訪問者の操作（実行のボタンか保存）で動かし始める。HTTP サーバーを立てないプログラムの標準出力も扱う。
  - AI のエージェントの、Go を実行する操作とテストを実行する操作も、ADR-0045 の Decision 6 と同じく訪問者の操作として扱う。
- コンパイラ、リンカ、標準ライブラリのパッケージの束は、Go を初めて動かすときに、ページのコンパイラの Web Worker が読む。
- 配る標準ライブラリは、全てのパッケージ（351 個）から始める。パッケージごとに取る形は、本実装の後に測る。
- 保存のたびに、コンパイラの Web Worker でビルドし、プログラムの Web Worker を作り直す。止めるときは、プログラムの Web Worker を終了させる。
- ページは、訪問者の package main に `import _ "playhost"` の 1 ファイルを足してコンパイルする。`playhost` は、ホストの Go で js/wasm 向けにコンパイルし、標準ライブラリの束に入れて配る。`playhost` は次の 2 つを持つ。
  - `database/sql` の driver `pglite`。プログラムの Web Worker が `postMessage` で、ページの PGlite に SQL を送る。
  - 偽のネットワークで待ち受ける訪問者の `ListenAndServe` に、HTTP のリクエストを渡す関数。訪問者のコードは、`http.ListenAndServe` も `http.Server` のメソッドも、変えずに書ける。
- プレビューから Go のサーバーへのつなぎ方は、ADR-0048 の Decision 5 にある。
  - ADR-0048: [実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する](0048-runtime-interfaces-and-bridges.md)

### 2. 動かすコードの隔離

プログラムの Web Worker は、`play.fukuemon.dev` と別の origin の `go-sandbox.fukuemon.dev` の、sandbox の iframe の中で動かす。  
コンパイルした Go のコードが `syscall/js` で、ページのストレージと外に届かないようにするためである。

ページ、iframe、プログラムの Web Worker の間のつなぎは、次のとおり。

```mermaid
flowchart TB
  subgraph Page["play.fukuemon.dev のページ"]
    Main["ページのスクリプト"]
    Compiler["コンパイラの Web Worker"]
    PG[("PGlite")]
  end
  subgraph Frame["sandbox の iframe（opaque な origin、CSP）"]
    Relay["中継のスクリプト"]
    Program["プログラムの Web Worker（blob の URL）"]
  end
  Compiler -->|WASM| Main
  Main -->|"postMessage（WASM、HTTP のリクエスト、SQL の結果）"| Relay
  Relay -->|postMessage| Program
  Program -->|"postMessage（HTTP のレスポンス、SQL）"| Relay
  Relay -->|postMessage| Main
  Main --> PG
```

- iframe は `sandbox="allow-scripts"` にし、`allow-same-origin` を付けない。iframe の origin は opaque になり、IndexedDB と Cache Storage を開けない。
- iframe の文書のレスポンスに、次の CSP を返す。プログラムの Web Worker は blob の URL から作るので、この CSP を継ぐ。

  ```text
  Content-Security-Policy: default-src 'none'; script-src blob: 'wasm-unsafe-eval' <中継のスクリプトを許す値>; worker-src blob:
  ```

  - 中継のスクリプトを許す値は、hash か `'self'` にする。opaque な origin の文書で `'self'` が中継のスクリプトに合うかは、確認していない。試作は `'unsafe-inline'` で流した（Verification）。

  - `connect-src` を許さないので、`fetch`、`XMLHttpRequest`、`WebSocket`、`EventSource` は、同じ origin へのものも含めて送られない。
  - `script-src` に http の URL を入れないので、`importScripts` で外のスクリプトを読めない。`import()` そのものが止まるかは、確認していない。`'unsafe-eval'` も入れない。
  - `'wasm-unsafe-eval'` は、プログラムの Web Worker が WASM をコンパイルするのに要る。

- iframe の文書のレスポンスに、`Cross-Origin-Embedder-Policy: require-corp` と `Cross-Origin-Resource-Policy: cross-origin` を返す。iframe を置くページが cross-origin isolation の状態でも、iframe を読み込めるようにするためである。
- ページは、`wasm_exec.js` と、プログラムの Web Worker のスクリプトを iframe に渡す。iframe は 2 つを連結した blob を作り、Web Worker を作る。
- iframe は、プログラムの Web Worker とページの間の message を中継するだけにする。ページは、iframe の `contentWindow` からの message だけを受ける。iframe は、親のページの origin からの message だけを受ける。
- コンパイルした WASM は、ページから iframe と、iframe から Web Worker の 2 か所とも transfer する。

### 3. sandbox の origin

sandbox の iframe の文書は、`go-sandbox.fukuemon.dev` から配る。  
`fukuemon.dev` と同じゾーンのサブドメインにし、ADR-0031 の Decision 1 に合わせて、iframe の文書を配る Worker を 1 つ足す。  
配信の設定の誤りで iframe に `allow-same-origin` が付いても、`play.fukuemon.dev` のストレージに届かないようにするためである。

### 4. HTTP のクライアント

訪問者の Go のコードの HTTP のリクエストは、同じ origin へのものも含めて、全て送らない。  
Decision 2 の CSP で、`connect-src` を許さない。

### 5. `go test` 相当と外部のモジュール

- `go test` 相当は、本実装で作る。テストの main を生成する処理が要る。
- 外部のモジュール（`go get`）は対象にしない。

## Verification

#289 の試作で、Go 1.26.4 の `cmd/compile` と `cmd/link` の js/wasm を、Playwright の Chromium（headless）で動かした（Apple M2、localhost の配信）。

配るファイルの大きさは次のとおり。

| ファイル                                                | raw       | brotli（品質 11） |
| ------------------------------------------------------- | --------- | ----------------- |
| `compile.wasm`                                          | 48.18 MB  | 6.21 MB           |
| `link.wasm`                                             | 11.10 MB  | 2.08 MB           |
| 標準ライブラリの全てのパッケージ（351 個）と `playhost` | 130.18 MB | 17.99 MB          |
| 合計                                                    | 189.46 MB | 26.27 MB          |

- API のサンプルが要るパッケージ（183 個）に絞った束は、brotli で 9.36 MB で、合計は 17.65 MB だった。
- `playhost` が `net/http` と `database/sql` を引き込むので、hello world 相当の WASM も 6.9 MB になった。

時間は次のとおり。

| 処理                                                                  | 初回    | 再訪    |
| --------------------------------------------------------------------- | ------- | ------- |
| コンパイラ、リンカ、標準ライブラリの取得と WASM のコンパイル          | 0.40 秒 | 0.73 秒 |
| API のサンプルの最初のコンパイル                                      | 1.01 秒 | 0.15 秒 |
| API のサンプルの最初のリンク                                          | 0.56 秒 | 0.50 秒 |
| Go を保存してから、ビルドしてプログラムの Web Worker が起動し直すまで | 0.62 秒 | 0.59 秒 |

- localhost の配信なので、取得の時間はほぼ入っていない。帯域を絞った回は測っていない。
- API のサンプルは、`iter.Seq` と `slices.Collect` を使い、コンパイルと実行が通った。
- 訪問者のコードは `http.NewServeMux` と `(&http.Server{...}).ListenAndServe()` のままで、プレビューにつながった。SQL のペインで足した行を、Go の API が返した。

同じ試作で、プログラムの Web Worker を、隔離の前の形（ページと同じ origin の Web Worker）と、Decision 2 の形で比べた。  
試作の iframe の CSP は、中継のスクリプトを HTML に直接書いたので、次の値にした。

```text
Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'; worker-src blob:
```

訪問者のコードとして、`syscall/js` で 1 項目ずつ試すプログラムを動かした。  
外への到達は、別のポートで待ち受ける受け口のログで判定した。  
cookie は、ページで set した後に、プログラムがページの origin に credential 付きで要求し、配信が受けた Cookie のヘッダで判定した。

| 項目                                        | 隔離の前                                | Decision 2 の形                        |
| ------------------------------------------- | --------------------------------------- | -------------------------------------- |
| ページの DOM（`document`、`parent`、`top`） | 無い                                    | 無い                                   |
| ページの IndexedDB（PGlite の保存先）       | 開けた                                  | 例外で拒まれた                         |
| `localStorage`                              | 無い                                    | 無い                                   |
| ページの cookie                             | ページの origin への要求に付いた        | 要求が送られなかった                   |
| `fetch`、`XMLHttpRequest`、`EventSource`    | 受け口に届いた                          | 受け口に届かなかった                   |
| `WebSocket`                                 | 受け口に Upgrade が届いた               | 受け口に届かなかった                   |
| `importScripts`                             | module の Web Worker なので例外になった | 読み込みに失敗し、受け口に届かなかった |
| `new Function` を通した `import()`          | 受け口に届いた                          | CSP が `'unsafe-eval'` を拒んだ        |

- CSP を付けて、ページと同じ origin を opaque な sandbox で開く形でも流した。受け口に何も届かなかった。
- CSP を外した形でも流した。opaque な origin のままで、`fetch`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`importScripts`、`import()` が受け口に届いた。外への要求を止めたのは CSP である。
- `allow-same-origin` を付けた形でも流した。IndexedDB を開けたが、開いたのは iframe の origin の空の DB で、ページの PGlite の保存先ではなかった。
- iframe の origin を、ページと別の site（`localhost` と `127.0.0.1`）にした形と、同じ site の別のポートにした形の両方で、結果は同じだった。
- CSP を外した形を、同じ site の別のポートと、ページと同じ origin を opaque な sandbox で開く形でも流した。どちらも IndexedDB は拒まれ、ページの origin への要求に、SameSite を指定しない cookie は付かなかった。`SameSite=None` の cookie は確認していない。
- 隔離の前と Decision 2 の形で、各 3 回の中央値を比べた。差は、各回のばらつきより小さかった。

| 区間                                                            | 隔離の前 | Decision 2 の形 |
| --------------------------------------------------------------- | -------- | --------------- |
| 起動から最初のプレビューまで（新しいプロファイル）              | 18.00 秒 | 18.30 秒        |
| 起動から最初のプレビューまで（再訪）                            | 2.84 秒  | 2.86 秒         |
| 保存から、ブラウザのペインに API の新しい応答が出るまで         | 1.129 秒 | 1.144 秒        |
| 保存から、ブラウザのペインに API の新しい応答が出るまで（再訪） | 1.021 秒 | 1.024 秒        |

- 新しいプロファイルの最初のプレビューは、Node の実行環境の npm install（約 15 秒）が大半を占める。
- Chromium のほかのブラウザでは確認していない。
- 次のことは確認していない。
  - `import()` そのものが CSP で止まること。試作の 2 つの形では、`new Function` の段で止まった。
  - Web Worker の中で作った blob の URL から、入れ子の Web Worker を作る形
  - 本番の HTTPS のドメインと Cloudflare の配信で、iframe の文書のレスポンスに COEP、CORP、CSP を返すこと
  - 複数の package のビルド。試作は package main の 1 つだけをビルドした。
  - `go test` 相当。試作では作っていない。

## Considered Options

| 選択肢                                   | 強み                                                                                              | 弱み                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **採用:** Go のコンパイラとリンカの WASM | 言語と標準ライブラリが手元の Go と同じになる。`net/http` のサーバーを変えずにプレビューにつなげる | 初回に brotli で 26.27 MB を読む。保存から起動し直すまでに約 0.6 秒かかる。`syscall/js` を呼べるので、隔離が要る   |
| Yaegi のインタプリタの WASM              | 読み込みが brotli で 5.78 MB。起動し直すのに 0.03 秒                                              | `iter` とジェネリックな関数の一部が動かない。計算の多いコードが遅い                                                |
| TinyGo                                   | 出力する WASM が小さい                                                                            | 訪問者が書き換えたコードを、サーバーでコンパイルすることになる。訪問者のコードをサーバーに送らない条件と両立しない |

動かすコードの隔離の選択肢は次のとおり。

| 選択肢                                                                         | 強み                                                                   | 弱み                                                                                                                    |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **採用:** 別の origin の sandbox の iframe の中の Web Worker と、iframe の CSP | ページのストレージと外への要求の両方を止められる。時間はほぼ変わらない | iframe の文書を配るパスとヘッダが増える。HTTP のクライアントを題材にできない                                            |
| ページと同じ origin の Web Worker で、Web Worker の `fetch` を差し替える       | 配る場所が増えない                                                     | `syscall/js` から、`XMLHttpRequest`、`WebSocket`、IndexedDB に届く。classic の Web Worker では `importScripts` にも届く |
| Go を実行する操作とテストを実行する操作に、ページが確認を出す                  | 隔離を作らなくてよい                                                   | ADR-0045 の Decision 4 を変える。エージェントが 1 回実行するたびに、利用者がボタンを押す                                |
| `syscall/js` を import するコードを、コンパイルの前に断る                      | 配る場所が増えない                                                     | import を読む処理が要る。`playhost` だけに許す形の抜けを、試作で確認していない                                          |

sandbox の iframe の origin の選択肢は次のとおり。

| 選択肢                                                        | 強み                                                                                                                                      | 弱み                                                                                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **採用:** 同じゾーンのサブドメイン `go-sandbox.fukuemon.dev`  | Cloudflare の同じゾーンで配れる。登録ドメインを足さない。`allow-same-origin` を誤って付けても、`play.fukuemon.dev` のストレージに届かない | ADR-0031 に合わせて Worker を 1 つ足す。same-site である                                                              |
| 別の登録ドメイン                                              | cross-site なので、cookie と same-site の扱いを考えなくてよい                                                                             | ドメインの登録と更新の費用、Cloudflare のゾーンと Terraform の管理が増える                                            |
| `play.fukuemon.dev` と同じ origin を opaque な sandbox で開く | 配る場所を増やさない。試作で、ストレージに届かず、CSP で外への要求も止まった                                                              | 配信の設定の誤りで `allow-same-origin` が付くと、`play.fukuemon.dev` の origin そのものになり、全てのストレージに届く |

HTTP のクライアントの選択肢は次のとおり。

| 選択肢                                                                      | 強み                                      | 弱み                                                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **採用:** 同じ origin へのものも含めて、全て送らない                        | CSP の `connect-src` を許さないだけで済む | 記事で、HTTP のクライアントを題材にできない                                                                   |
| `connect-src` に `play.fukuemon.dev` を足し、同じ origin への要求だけを通す | 同じ origin のパスを取得するコードが動く  | opaque な origin からの要求になるので、`play.fukuemon.dev` の配信が CORS のヘッダを返さないと、応答を読めない |

## Consequences

### Positive

- 訪問者は、手元の Go と同じ言語で書ける。性能を測る題材も、コンパイルした WASM の速さで扱える。
- 訪問者の Go のコードは、ページの IndexedDB と cookie に届かない。`fetch`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`importScripts` で外へ要求を送れない。Go を実行する操作に確認を出さない前提が成り立つ。

### Negative

- 初回に、brotli で 26.27 MB を読む。Yaegi の 5.78 MB の約 4.5 倍である。
- Go のコードを保存してから動くまでに、ビルドと起動で約 0.6 秒かかる。
- Go のサーバーのプレビューは、WebContainers に依る。
- 訪問者の Go のコードは、`playhost` の driver を通して、ページの PGlite の DB を読み書きできる。Node のコードも同じ DB に届くので、受け入れる。
- 記事の Go のコードは、HTTP のクライアントで、外の API も `play.fukuemon.dev` のパスも呼べない。
- sandbox の iframe の文書を配るパスと、そのレスポンスヘッダ（CSP、COEP、CORP）を保つ必要がある。CSP を外すと、外への要求が通る。
