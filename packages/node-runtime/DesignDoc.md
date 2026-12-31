---
type: feature-design
title: Node の実行環境
description: unkernel で訪問者の Node と npm を動かし、ファイル、プロセス、ポート、HTTP とコンソールの記録を store と関数で公開するパッケージの目的、範囲、構成、制約
status: draft
governs:
  - packages/node-runtime/
verified_commit: unverified
---

# Node の実行環境

## Purpose

`@fukuemon/node-runtime` は、訪問者の Node と npm をブラウザ内の unkernel で実行する。  
画面には記録を store で、操作を関数で公開し、unkernel の API を見せない。  
実行方式を差し替えるときに、修正する範囲を `src/unkernel/` だけにするため。

- packages/node-runtime の ADR: [node-runtime-with-unkernel](adr/node-runtime-with-unkernel.md)
- packages/node-runtime の ADR: [runtime-files-outside-workdir](adr/runtime-files-outside-workdir.md)
- ルートの ADR: [record-http-and-console](../../docs/adr/record-http-and-console.md)

## Scope

対象。

- 画面との境界の型 `NodeRuntime` と、起動関数 `bootUnkernelRuntime`・`createUnkernelBackend`
- unkernel に依存する処理を閉じる型 `RuntimeBackend` と、その実装（`src/unkernel/`）
- 実行環境内の Node とプレビューのページで動作するファイル（`src/guest/`）
- 記録行を出力から抜き出し、store に格納する処理
- 実行環境が追加するファイルと、プロセスに渡す環境変数

対象外。

- いつ起動し、いつ再起動し、いつ保存するか。[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#起動から実行まで)の `src/features/ide/session/` で扱い、保存は同じ文書の[保存](../../apps/playground/DesignDoc.md#保存)にある。
- DB 接続の中継。[@fukuemon/runtime-bridge](../runtime-bridge/DesignDoc.md) で扱う。
- 記録の表示。`apps/playground` のペインと `@fukuemon/ui` で扱う。

## Structure and Flow

### ディレクトリ

```text
packages/node-runtime/src/
  *.ts            NodeRuntime の型、bootWithBackend、store、記録の行を抜き出す処理（record-lines.ts）
  unkernel/       RuntimeBackend の unkernel 実装。unkernel を import するのは、kernel.ts と index.ts だけ
  guest/          実行環境の中の Node とプレビューのページで動くファイル（preload、プレビューに入れるスクリプト、ファイル監視）
```

- 直下は `src/unkernel/` を import しない。`src/unkernel/index.ts` が直下の `bootWithBackend` を呼び出し、`./unkernel` から公開する。
- `unkernel/` が直下から import するのは、型、環境変数の組み立て（`visitorEnv`）、起動の共通処理（`bootWithBackend`）、エラークラス（`PathNotFoundError`）だけ。
- `guest/` は直下と `unkernel/` を import しない。直下と `unkernel/` は、`guest/` のファイルを文字列（`?raw`）として読み込み、実行環境に書き込むか、プレビューに挿入する。値のツリーに変換する処理（`guest/console-value.cjs`）は、preload とプレビューのスクリプトが共有する。
- `guest/` の型は、Node の型を読み込む `tsconfig.node.json` で確認する。

### NodeRuntime

型は `src/types.ts` にある。

- `NodeRuntime` はファイル（`files`）、プロセス（`processes`）、ポート、HTTP 記録、コンソール記録の store と、操作関数を持つ。
  - コンソールで受け付けた `error` の累計 store（`consoleErrors`）も持つ。
  - store と関数が渡すデータはシリアライズできるプレーンな値だけにし、`unkernel` の型を含めない。
- `bootUnkernelRuntime` は、`createUnkernelBackend` が作成した backend、初期ファイル、DB を使うか（`database`）を受け取り、起動の Promise を返す。
  - 確定処理（`commit`）を除く起動が 30 秒以内に終わらないときは `BootError`（`timeout`）で失敗し、後から起動したインスタンスを破棄する。
  - 確定処理は起動の 30 秒に含めない。`bootUnkernelRuntime` は 30 秒の計測を止めた後に、確定処理が終わるまで最大 5 秒待つ。
  - 失敗は理由（`crossOriginIsolated` が `false`、ブラウザに JSPI が無い、30 秒で終わらない、そのほか）を持つ。
- `database` が `true` のときは、訪問者のプロセスに DB 接続先の環境変数と、終了させない preload を渡す。PGlite と DB の状態は持たない。
- `startScript` はスクリプトを作業ディレクトリの外に書き込み、`node` で起動する。`processes.list` に入れず、環境変数を渡さず、端末を付けない。`@fukuemon/runtime-bridge` が中継スクリプトを起動するために使う。
- `processes` が返す `ProcessHandle.hasListened()` は、そのプロセスの出力に `listen` の記録があったかを返す。
  - `ProcessHandle.listenedPorts()` は、そのプロセスが待ち受けたポートを返し、待ち受けをやめた後も `exit` が解決した後も残る。
  - `node:http` のサーバーだけが記録を出すため、`net` などのサーバーでは `hasListened()` が `false`、`listenedPorts()` が空のままになる。
  - どちらも `exit` が解決した後も読める。
- `files.readAll` は、作業ディレクトリのファイルをパス、種別、サイズ、テキストの中身で返す。
  - `exclude` に該当するパスは読み込まず、`maxBytes` を超えるものとテキストとして読めないものは `text` を `null` にする。
  - `limit` を超えた時点で `ReadLimitError` で失敗する。
  - 同時に読み込むのはツリー全体で 32 個までにする。
- ツリーの store は、`node_modules` 配下をパッケージのディレクトリまでにする。中身まで出すと項目が数千になるため。
- `ports` は、中継ページのウィンドウを backend に登録する `attachPreview(port, contentWindow, onLoadFailed?)` を持つ。
  - 返す関数を呼ぶと登録を解除する。
  - 省略できる `onLoadFailed` は、読み込みの知らせを受けたときに、そのページの画面遷移の要求が失敗していれば呼ぶ。
  - サーバーが返した 4xx と 5xx は失敗にしない。
- 起動引数は、省略できる `onStage`（`disk`、`kernel`）と `onNotice` を持つ。`onNotice` の値は次のとおり。
  - `packages-reset`: バージョン変更で追加パッケージが消えたことを通知する。
  - `packages-reset-after-failure`: 永続ディスクでの起動が一度も完了しないうちに、記録にあるディスクを破棄して起動したとき、追加パッケージが消えたことを通知する。
  - `not-persisted`: 別のタブか、同じページの前の実行環境がディスクを使用中のため、追加パッケージが保存されないことを通知する。
  - `not-persisted-browser`: ブラウザがディスクを開かせないとき（シークレットウィンドウなど）に、追加パッケージが保存されないことを通知する。
- `bootUnkernelRuntime` と `createUnkernelBackend` は subpath export `./unkernel` から公開する。`apps/playground` でこの subpath を import するのは、`src/features/ide/session/launch/runtime-backend.adapter.ts` だけ。

### RuntimeBackend

直下と実装（`unkernel/`）の間は `RuntimeBackend`（`src/backend.ts`）で分ける。

| 処理              | `unkernel/` の責務                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isSupported`     | `crossOriginIsolated` と `checkSupport()` の判定。起動できないときは理由（`not-isolated`、`unsupported-engine`）を返す                                                                                                   |
| `boot`            | 起点 JSON の取得、OPFS ディスクの確保、カーネルの起動、初期ファイルと `guest/` の書き込み                                                                                                                                |
| `commit`          | 省略可能。起動全体の完了後に呼ばれる確定処理。通知の発行、OPFS ディスクの記録、古いディスクの削除を行う                                                                                                                  |
| `spawn`           | `NODE_OPTIONS` と環境変数の組み立て、`vite` の直接起動の判定。`internal` のプロセスには渡さない                                                                                                                          |
| `spawnShell`      | `/bin/sh -l` の PTY の起動                                                                                                                                                                                               |
| `ports`           | `/proc/net/tcp` と `/proc/net/tcp6` を 250 ms ごとに読んで待ち受けたポートを通知し、中継ページの `url` と `relayUrl`、iframe の `sandbox` と `allow` を渡す                                                              |
| `previewMessages` | プレビューからの `postMessage` の受信。`attachPreview(port, contentWindow, onLoadFailed?)` で登録した中継ページの `contentWindow` でポートを識別して渡し、遷移の要求が失敗した読み込みの知らせでは `onLoadFailed` を呼ぶ |
| `files`           | BusyBox の `find` 等による一覧取得、読み込み、書き込み、変更監視（`guest/watch-files.cjs`）。パスが無いときは `PathNotFoundError` を投げる                                                                               |
| `teardown`        | `vm.sync()`、`vm.stop()`、`exited` の順に待ち、OPFS ディスクのロックを解放する                                                                                                                                           |

- 直下では、store、記録行を抜き出す処理、30 秒の判定、プレビュー URL の確認、`startScript` を扱う。
- 直下は、`url` と `relayUrl` の両方が `https:` で、ツールページと別の origin であり、かつ 2 つが同じ origin であるポートだけを `ports` の store に入れる。同じ origin のページを `allow-same-origin` の iframe で開くと、プレビューのスクリプトがツールページを操作できるため。
- `previewTargetOrigin` は省略できる。プレビューのスクリプトの宛先 origin で、`unkernel/` はプレビューの origin を渡す。省略するとツールページの origin になる。
- `isSupported` が 30 秒の上限後に解決したときは、直下は `boot` を呼ばない。
- 直下は `boot` に `AbortSignal` を渡し、上限を過ぎたら中止にする。`src/unkernel/` は、起点 JSON の取得、ロックの取得、カーネルの起動（起動し直しを含む）、マウント、初期ファイルと `guest/` の書き込みの各段階の前後で中止を確認し、中止したときはカーネルを停止してロックを解放する。
- 直下は、最初のファイル一覧の読み込みを含む起動全体が 30 秒以内に完了した後、30 秒の計測を止めてから `commit` を呼ぶ。上限を超えたときと読み込みに失敗したときは `commit` を呼ばない。
- 訪問者のプロセスに渡す環境変数は `src/env.ts` が作る。

### 記録

- preload は、記録行の先頭にプレフィックス（HTTP は `@@fd:http `、コンソールは `@@fd:console `）を付けて標準出力に書く。直下の `record-lines.ts` がプロセスの出力からその行を抜き出して store に格納し、残りを端末に渡す。
- 行が途中で切れて届いたときは、改行がそろうまで端末に渡さない。チャンクの末尾がプレフィックスの先頭数文字のときは 50 ms 待つ。プレフィックスから 4 MB を超えても改行が来ないときは、記録行でないとみなす。
- コンソールの記録（`guest/console-trace.cjs`、`guest/preview-console.cjs`）は、`console.debug` から `console.error` までの 5 つをラップし、引数を値のツリーに変換する。
  - getter、`toJSON`、Proxy のトラップは実行しない。訪問者のコードを記録のために実行しないため。例外と上限値は `guest/console-value.cjs` にある。
  - 書式指定子（`%s`、`%o`）は解釈せず、引数をそのまま記録する。プレビューで捕捉されなかった例外と、処理されなかった Promise の拒否は記録しない。
  - preload は、標準出力が端末のときだけ記録行を出力する。パイプやファイルに書くプログラムの出力に、記録の JSON を混ぜないため。
  - `previewConsoleScript` に渡す宛先の origin は、`previewTargetOrigin` で指定するプレビューの origin である。
  - unkernel のプレビューのスクリプト（`preview-console.cjs`）は `window.top` を使わない。`apps/playground` が記事の iframe に埋め込まれることがあるため。
  - 送信経路は、プレビューの iframe から `window.parent`（中継ページ）、中継ページからその `window.parent`（ツールページ）の 2 段にする。
  - プレビューの iframe は中継ページと同じ origin なので、宛先を自分の origin にして送る。中継ページは、送信元がプレビューの iframe の `contentWindow` であることを確認してから、確認済みのツールの origin を宛先にして転送する。
- HTTP の記録（`guest/http-trace.cjs`）は、`http.Server` の `emit` をラップし、リクエストとレスポンスを 1 行に書く。本文は先頭の 64 KB だけを記録する。
  - 実行環境内のサーバーへの `fetch` に、送信元を示すヘッダ `x-playground-from` を追加する。外部のサーバーへの `fetch` と、origin が変わるリダイレクト先には送らない。
- 記録行は訪問者のプログラムも出力できるため、読む側は形式と大きさを確認し、合わないものを破棄する。
- store は件数に上限を置き、古い記録を消す。プロセスの出力は 1 つにつき 1 MB、コンソールの記録は 1000 件、HTTP の記録は 500 件である。
  - コンソールの記録は 1000 件を超えると古いものを消すが、`consoleErrors` の累計は減らない。
  - `consoleErrors` の累計は、コンソールの記録を store にまとめて入れる前の、受け付けた時点で増える。

### 実行環境が追加するファイルとプロセス

- preload、`startScript` のスクリプト、ポートの URL を書くファイル（`/tmp/fukuemon-playground/ports.json`）は、作業ディレクトリの外の `/tmp` 配下に置く。
- `start` で起動するプロセスとシェルには、次の環境変数を渡す。
  - `NODE_OPTIONS`: preload ごとの `--require <絶対パス>`。HTTP とコンソールの preload は常に、終了させない preload は DB を使うときだけ追加する。
  - `PLAYGROUND_PORTS_FILE`: ポートの URL を書くファイルのパス。
  - DB を使うときは、`PGHOST`、`PGUSER`、`PGDATABASE`、`DATABASE_URL`。

### unkernel の実装

`RuntimeBackend` の unkernel 実装は `src/unkernel/` にある。  
unkernel を import するのは `kernel.ts` と `index.ts` で、ほかは仮想マシンの操作を型 `Vm`（`vm.ts`）で受ける。  
教材の ID、イメージの URL、プレビューの origin は `createUnkernelBackend` の引数で受け取る。

registry のレスポンスの Edge キャッシュは未実装。

- 起動の設定は、`unkernel-smp.wasm`、`cpus=4`、`memoryMiB=1536`、worker モード、HTTP ディスクの `cacheTurns: true` と `chunkSize: 4 MiB` にする。
- ディスクは、読み取り専用の OS `pruned.erofs`、教材ごとの読み取り専用の `nm-pb.erofs`、書き込みを受ける OPFS の永続ディスクの 3 つにする。
- `/work` は tmpfs にし、起動のたびに起動引数で受けたファイルを書き込む。訪問者のファイルのうち IndexedDB に保存しないもの（`.env` などのシークレット、ビルドの出力、上限を超えたファイル）を、永続ディスクに残さないため。
  - apps/playground の ADR: [save-visitor-files](../../apps/playground/adr/save-visitor-files.md)
- `nm-pb.erofs` は `/work/node_modules` に `redirect_dir=on` の overlay で載せる。upper と work は永続ディスクの `/data/nm-upper` と `/data/nm-work` に置く。ディスクを付けずに起動したときは、tmpfs の `/run/nm-upper` と `/run/nm-work` に置く。
- 起動のたびに、tmpfs、EROFS、overlay のマウントをホストから `vm.exec` で実行する。マウントだけを `root` で実行し、最後に `/work` と `/work/node_modules` の所有者を標準の `user`（uid 1000）にする。
- `nm-pb.erofs` は、中のファイルの所有者を uid 1000 にして作成する。overlay の下の層のディレクトリとファイルはこの所有者のまま見えるため、root の所有にすると `npm install` が書き換えられない。
- 訪問者のプロセス、ファイル操作、実行環境が追加するファイルの書き込みは、`user` を指定せず、標準の `user` で実行する。
- 自動の `npm install` は `--ignore-scripts` を付けて実行し、registry のレスポンスは Edge でキャッシュする（未実装）。
  - `--ignore-scripts` は `apps/playground` が付ける。
- 入っている依存（`node_modules/.package-lock.json`）が作業ディレクトリのロックファイルと一致するときは、自動の `npm install` を省く。省く条件は `apps/playground` が決める。
  - apps/playground の ADR: [node-runtime-boot](../../apps/playground/adr/node-runtime-boot.md)
- ブラウザの対応は `checkSupport()` で確認し、JSPI が無いときは起動せずに案内を出す。

#### イメージの配信

イメージは、`runtime-images.fukuemon.dev` の Worker が R2 バケットから返す。  
バケットと Worker はシェルのペインと共有し、イメージファイルは共有しない。

- ルートの ADR: [shell-pane-with-unkernel](../../docs/adr/shell-pane-with-unkernel.md)

| パス（`/images/` の下）                               | 中身                                                         | `Cache-Control`                       |
| ----------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------- |
| `os/node/<os-id>/pruned.erofs`                        | 教材で共有する OS イメージ                                   | `public, max-age=31536000, immutable` |
| `nm/<material-id>/<nm-id>/nm-pb.erofs`                | 教材ごとの `node_modules` と事前バンドル                     | `public, max-age=31536000, immutable` |
| `kernel/<unkernel-version>/unkernel-smp.wasm`         | Brotli で圧縮したカーネル                                    | `public, max-age=31536000, immutable` |
| 各 ID の下の `NOTICE.md`                              | 各イメージの著作権表示、ライセンス全文、ソースの入手先       | `no-cache`                            |
| 各 ID の下の `sbom.json`                              | 各イメージの CycloneDX 形式の SBOM                           | `no-cache`                            |
| `sources/<組>/<バージョン>-<SHA-256 の先頭 8 桁>.tar` | コピーレフトの部品のソースの控え                             | `public, max-age=31536000, immutable` |
| `node/<material-id>.json`                             | 現在の `os-id`、`nm-id`、サイズ、SHA-256、`NOTICE.md` のパス | `no-cache`                            |

- `<os-id>` と `<nm-id>` は、元のバージョンと SHA-256 の先頭 8 桁から作る。
- `<material-id>` は、サンプルでは `sample` の ID、記事の教材では埋め込み ID の `/` を `.` に替えた値にする。
  - この対応は `apps/playground` の `src/domain/project/material-id.ts` で扱う。
- 起動の起点は `node/<material-id>.json` だけにする。ファイルのパスはこの JSON から決める。
- Worker は、`immutable` なパスの単純な `GET` を、事前 `head` なしの R2 `get` 1 往復で返す。
  - 対象は `If-None-Match` と `If-Range` が無く、`Range` 無しか `bytes=start-end`・`bytes=start-` のリクエストである。
  - `HEAD`、`no-cache` のオブジェクト（起点 JSON、`NOTICE.md`、`sbom.json`）、条件ヘッダ付き、suffix Range や不正な `Range`、`get` 失敗時は `head` を先に読む。
  - `head` 経由では、サイズと `httpEtag` と `uploaded` から `If-None-Match`、`Range`、`If-Range` を Worker が判定する。
  - どちらの経路でも `httpEtag` を強い `ETag`、`uploaded` を `Last-Modified` で返す。`Range` には 206、範囲外には 416 で応答する。
  - `head` 経由の本文は、決めた範囲と `onlyIf.etagMatches`（`head` で読んだ ETag）を付けた R2 の `get` で読む。
  - `head` と `get` の間にオブジェクトが入れ替わって `get` が本文を返さないときは、`head` から 1 回だけやり直す。
  - やり直しでも入れ替わっていたときは、`Retry-After: 1` と `Cache-Control: no-store` を付けた 503 を返す。
- `.erofs` は zstd で圧縮済みなので、`application/octet-stream` で返し、`Content-Encoding` を付けない。付けると `ETag` が弱くなるか、`Range` のバイト位置が圧縮後の位置になる。
  - 出典: [Cloudflare: Using ETag Headers with Cloudflare](https://developers.cloudflare.com/cache/reference/etag-headers/)
- カーネルは、Brotli 圧縮済みのファイルを `Content-Type: application/wasm` と `Content-Encoding: br` で返す。
- play の origin から読み込むため、CORS ヘッダを返す。
  - `Access-Control-Allow-Origin` に play の origin を返す。
  - `Access-Control-Allow-Headers` に `Range`、`If-Range`、`If-None-Match` を入れる。
  - `Access-Control-Expose-Headers` に `ETag`、`Last-Modified`、`Content-Range`、`Content-Length`、`Accept-Ranges` を入れる。
  - `Access-Control-Max-Age` で preflight の結果を保持させる。
  - 出典: [Cloudflare R2: Configure CORS](https://developers.cloudflare.com/r2/buckets/cors)
- カーネル、BusyBox、Alpine のパッケージ、`node_modules` の依存は、GPL-2.0-only を含む複数のライセンスで配布する。イメージ作成スクリプトが、各 ID の隣に `NOTICE.md` と `sbom.json`（パッケージ名、バージョン、ライセンス、ソースの入手先）を作成する。プレイグラウンドのライセンスページは、この 2 つと unkernel のソースのタグ、Alpine のソースの場所へリンクする。
  - 出典: [unkernel の THIRD-PARTY.md](https://github.com/pithings/unkernel/blob/main/THIRD-PARTY.md)
  - 配布ファイルに無い著作権表示と文書は、`scripts/unkernel-license-overrides/overrides.json` と `texts/` から補う。
  - `scripts/build-unkernel-images.mts` は引数なしでこのディレクトリを常に読む。
  - `overrides.json` の 1 件は purl の 1 つに対応し、バージョンが違う部品には当てない。
  - カーネルの部品は `unkernel` のバージョンも一致するときだけ当てる。
  - 配布ファイルから取れた著作権表示と文書は、上流のコピーで置き換えない。
  - 文書のコピーと `overrides.json` の SHA-256 が一致しないときは、生成を失敗にする。
  - カーネルの BusyBox の aports のリンクは `aportsCommit` で固定し、`unkernel` のバージョンが変わるとブランチの先頭のリンクに戻る。
  - OS と `node_modules` の `NOTICE.md` は、そのイメージの組み立てスクリプトを案内する。
- コピーレフトの部品のソースの控えは、組ごとの tar として `/images/sources/<組>/<バージョン>-<SHA-256 の先頭 8 桁>.tar` で配信する。
  - Worker は `apps/runtime-images/src/route.ts` の `SOURCE_GROUPS` にある 10 組だけを許可する。
  - 応答には `Content-Type: application/x-tar` と `Cache-Control: public, max-age=31536000, immutable` を付ける。
  - 組、バージョン、コミット、取得元の URL、各ファイルの SHA-256、tar のサイズと SHA-256 は `scripts/unkernel-sources.json` にまとめる。
  - tar は `node scripts/build-unkernel-sources.mts --out <出力先> [--sources-dir <dir>]` で作成する。
  - ファイルまたは作成した tar が一覧と一致しないときは、作成を失敗にする。
  - tar は名前順の ustar 形式にし、時刻と所有者を 0、権限を 0644 に固定し、中の圧縮ファイルは再圧縮しない。
  - `NOTICE.md` に「ソースの控え」の節を足し、カーネルの組は `unkernel` のバージョンが一致するときだけ当てる。
  - 一部のファイルから取った著作権表示を載せる部品には、取得元とソースの控えへのリンクを併記する。
  - Linux の生成後の `.config` は上流が公開していないため、ソースの控えには含めない。
  - R2 へ配置するときは、`/images/sources/` のパスの許可が Worker のコードにあるため、`SOURCE_GROUPS` に組を追加した場合に Worker の配信が成功したことを確認してからソースの控えの tar を置く。  
    `NOTICE.md` は、tar の URL が 200 を返すことを確認した後に反映する。

#### OPFS ディスクの識別と破棄

OPFS ディスクが保持するのは、`node_modules` への書き込み（`nm-upper`）とルートへの書き込み（npm のキャッシュなど）だけ。  
訪問者のファイルの正は IndexedDB で、ディスクはイメージから作り直せる派生物になる。

```mermaid
sequenceDiagram
  participant T as ツールページ
  participant L as Web Locks
  participant S as IndexedDB の記録
  participant U as unkernel

  T->>S: ① 最後に使ったディスクの name と version を読む
  T->>T: ② node/{material-id}.json から version（os-id と nm-id）を決める
  T->>L: ③ material-id のロックを ifAvailable で取る
  alt ロックを取れない（別のタブが使っている）
    T->>U: ディスクを付けずに起動する
    T-->>T: node_modules への書き込みが保存されないことを画面に出す
  else ロックを取れた
    T->>U: ④ 同じページでの再起動か、version が違うか記録が無いときは、新しい世代のディスクを開く。それ以外は、記録にあるディスクを開く
    U-->>T: 起動した
    opt version が変わったか、永続ディスクで起動が完了する前にディスクを破棄した
      T-->>T: ⑤ 追加パッケージをインストールし直す通知を 1 回出す
    end
    T->>S: ⑥ 開いたディスクを記録する
    opt 古いディスクが残っている
      T->>U: ⑦ resetDataDisk で古いディスクを消す
    end
  end
```

※ 丸数字は、ロックを取れたときに通る順を表す。

- ディスクの `name` は `node-<material-id>~<世代>`、`version` は `<os-id>.<nm-id>` にする。世代は 1 から始め、同じページでの再起動とバージョン変更で 1 つ進める。起動に失敗した後の起動も同じページでの再起動に数え、失敗した起動で開いたディスクは次に成功した起動の後に消す。
- unkernel は OPFS ディスクを開けないときも起動し、`kernel.disks` の該当ディスクを `persistent: false` にして理由を `notice` に入れる。`src/unkernel/` はこの値で保存できるかを判定する。
- `notice` が使用中を示すときは、カーネルを停止して `exited` を待ってから、同じディスクで起動し直す。起動し直しは 2 回までで、直前の起動と同じ時間がかかると最初の起動から 15 秒を超えるときは始めない。使用中の起動は 1 回に約 5 秒かかり、30 秒の起動上限に残りの時間を確保するため。
- 使用中だったときは、起動し直しが成功しても失敗しても、前の `vm.stop()` と `exited` の時間、かかった時間、起動し直した回数をコンソールに記録する。
- ディスクが永続でないまま起動するときは、ディスクを記録せず、古いディスクも消さず、overlay の upper と work を tmpfs に置いて通知する。
- ロックはツールページが起動から終了まで持つ。別のタブが持っているときは、ディスクを付けずに起動する。OPFS ディスクにはスナップショットのモードが無いため。
- ディスクを付けないタブは、`node_modules` の overlay の upper と work を tmpfs に置く。追加でインストールしたパッケージは、そのタブを閉じると消える。
- 古いディスクは、新しいディスクの起動に成功してから消す。消せなくても起動は続け、次の起動で消し直す。
- 最初のファイル一覧の読み込みまでが 30 秒以内に完了した後、30 秒の計測を止め、通知の発行、ディスクの記録、古いディスクの削除を順に行う。
  - 記録の書き込みと古いディスクの削除には 5 秒の上限を置き、時間内に終わらないときは警告ログを出して起動を続ける。
  - 上限を超えた後に前の段階が終わっても、古いディスクの削除や 2 回目の記録へは進まない。古いディスクは、記録を書き終えた後にだけ消す。
- バージョンが変わったときは、`/data/nm-upper` だけを残さずディスクごと消す。lower を変えた overlay の upper は動作が保証されないため。
  - 出典: [Linux kernel: Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html)
- バージョンが変わったときに破棄するのは、追加でインストールしたパッケージ、`.vite` の再生成物、npm のキャッシュだけ。作業ディレクトリのファイルは起動のたびに起動引数で受けたファイルを tmpfs に書き込むため、退避しない。追加でインストールしたパッケージは、`package.json` から `npm install` でインストールし直す。
- 同じページでは同じ名前のディスクを開き直さず、世代で名前を変えて開く。`vm.stop()` と `exited` の後でも、負荷の後に前のカーネルがディスクの排他ハンドルを持ち続けると使用中になるため。
  - ハンドルを持ち続ける理由は未確認。
- 同じページの再起動でも古い世代のディスクを消すため、追加でインストールしたパッケージと npm のキャッシュは再起動のたびに入れ直す。
- 追加パッケージが消えたことを知らせる通知は、version が変わったときと、永続ディスクでの起動が完了する前に記録にあるディスクを破棄したときに出す。
  - ページで永続ディスクでの起動が一度も完了しないうちに、記録と version が同じディスクを破棄して永続ディスクで起動できたときは通知を出す。別のタブが使用中のためディスクなしで起動し、その後に起動し直したときも含む。
  - 永続ディスクでの起動が完了した後の起動し直しでは、失敗やディスクなしの起動を挟んでも通知を出さない。
- ページを離れる前に `vm.sync()`（13〜14 ms）を呼ぶ。呼ばないと直前の書き込みが失われ、中身が欠けたファイルを読むことがある。
  - 呼ぶのは `src/unkernel/` で、`NodeRuntime` と `RuntimeBackend` の型に同期の操作は追加しない。`apps/playground` は同期を意識しない。
  - `files.writeFile` の後は、最後の書き込みから 2 秒（デバウンス）で呼ぶ。`visibilitychange` で隠れたとき、`pagehide` のとき、`teardown` ではすぐに呼ぶ。

#### DB 接続の中継

ゲスト内の中継スクリプトは、今のまま Node で `/tmp/.s.PGSQL.5432` を待ち受け、`startScript` の標準入出力でページと接続する。  
`@fukuemon/runtime-bridge` は変更しない。中継スクリプトも `startScript` も変更しない。

- `pg` は問い合わせを終えてから閉じるとき、`Terminate` を送ってから接続を閉じる。このときは応答を待つ要求が無いため、半クローズで応答が失われる恐れは小さい。問い合わせの実行中に閉じるときは、`Terminate` を送らずに接続を切る。
- 同時接続は、中継スクリプトが接続 ID で分けている。

実物のイメージと実際の `pg` で確認した動作は次のとおり。

- 順に開いて閉じる 5 接続、8 接続と 16 接続の同時の問い合わせ、トランザクションを待つ接続が通る。
- 1 行 2 MiB と 5 MiB の応答、約 5 MiB の 48,545 行の応答、5 MiB の要求が欠けずに通る。
- 問い合わせの実行中に `end()` を呼ぶと、その問い合わせは `Connection terminated` で失敗し、次の接続は使える。

headless の Chromium で 1 回ずつ確認した。  
Firefox と WebKit は未確認。

#### プレビューの origin

プレビューはツールページと同じサイトの兄弟サブドメインに置く。  
ホスト名は、本番が `preview.fukuemon.dev`、開発が `dev-preview.fukuemon.dev` とする。

- ADR: [preview-on-sibling-origin](adr/preview-on-sibling-origin.md)

```mermaid
sequenceDiagram
  participant T as ツールページ
  participant R as 中継ページ（プレビューの origin）
  participant F as 中継ページの中のプレビューの iframe
  participant W as Service Worker
  participant G as ゲストの Vite

  T->>R: ① 中継ページを iframe で開く
  R->>W: ② Service Worker を登録する
  T->>R: ③ preview:open でプレビューの URL を渡す
  R->>F: ④ Service Worker が有効になってから URL を iframe の src にする
  F->>W: ⑤ ページと資源をリクエストする
  W->>R: ⑥ リクエストを MessagePort と一緒に渡す
  R->>T: ⑦ postMessage でリクエストを渡す
  T->>G: ⑧ Cookie を付け、vm.connect の上の HTTP/1.1 でリクエストする
  G-->>T: レスポンス
  T-->>R: レスポンス
  R-->>W: レスポンス
  W-->>F: COEP と CORP を足し、WebSocket の差し替えスクリプトを挿入したレスポンス
  R->>T: ⑨ 内側の iframe の load で preview:loaded を送る
  opt HMR の WebSocket
    F->>R: 差し替えた WebSocket が postMessage で送る
    R->>T: postMessage で渡す
    T->>G: vm.connect でポートに接続する
  end
```

※ 丸数字は、毎回通る順を表す。

- Service Worker はゲストのレスポンスに `Cross-Origin-Embedder-Policy: require-corp` と `Cross-Origin-Resource-Policy: cross-origin` を付ける。ツールページが cross-origin isolated のため、iframe の文書にも COEP が必要。
- Service Worker が動く前の中継ページの文書にも、Worker が同じ 2 つのヘッダを返す。
- Service Worker は、遷移のレスポンスが UTF-8 か `charset` 指定の無い HTML のときに、WebSocket を `postMessage` に差し替えるスクリプトを追加する。コンソール記録のスクリプトは追加せず、ツールページ側（`src/unkernel/`）が HTML に挿入する。
- `/` で始まる `Location` は、ツールページが `/__uk/<port>` 配下のパスに書き換える。[HTTP のリクエストと Cookie](#http-のリクエストと-cookie)
- ゲストが `http://127.0.0.1:<port>/x` の形の絶対 URL を `Location` に返すと、プレビューは origin の外へ移動する。
- Worker、Service Worker、中継ページは `apps/preview` にある。
- ツールページへ渡す `OpenPort` の `url` は `https://<プレビューの origin>/__uk/<port>/` にする。ポートはクエリでなくパスに入れ、ツールページの origin はクエリで渡さない。
  - 中継ページは Service Worker のスコープ外にある `/__relay/<port>` に置く。Service Worker は `/__uk/` をスコープにし、中継ページ内のプレビュー iframe は `/__uk/<port>/<path>` を開く。
  - `apps/playground` の `toAssignedUrl` は、`port.url` のパス接頭辞 `/__uk/<port>/` を残し、欄のパスを接頭辞の後ろにつないだ URL を返す。`initialPath` は接頭辞を除いたパスとクエリを欄に出す。
- `OpenPort` の `relayUrl` は、中継ページの絶対 URL `https://<プレビューの origin>/__relay/<port>` にする。
- `PortFrame` と中継ページは次の順でやり取りする。
  1. `PortFrame` の iframe が `relayUrl` を開く。
  2. iframe の `load` で、`PortFrame` は `attachPreview` でウィンドウを登録してから、`{ type: "preview:open", url }` を中継ページの origin を宛先にして送る。`url` は `toAssignedUrl` が返した URL。
  3. 中継ページは、ページの `load` までに `preview:open` の受信を登録し、Service Worker が有効になるまで `url` を保持してから、内側のプレビュー iframe の `src` に設定する。
     - 中継ページは Service Worker のスコープ外にあり、`navigator.serviceWorker.ready` は解決しないため、登録結果の `statechange` で `activated` を待つ。
     - `url` は、中継ページと同じ origin で、パスが `/__uk/<そのページのポート>/` で始まるものだけを受ける。
  4. 内側の iframe の読み込みが完了したら、中継ページは `{ type: "preview:loaded" }` をツールページの origin を宛先にして送る。
  5. `PortFrame` は、開いた中継ページの `contentWindow` と origin の両方が一致する `preview:loaded` を受けたときに、`PREVIEW_TIMEOUT_MS` の判定で読み込み完了とする。
     - 画面遷移の要求が失敗した読み込みの知らせ（接続の失敗、本文の途中の切断、期限切れ、返事の前の知らせ）は、起動の段階で覆っている間は読み込み完了にせず、時間切れにする。
     - サーバーが返した 4xx と 5xx は読み込み完了とする。
- 「別のタブで開く」ボタンは出さない。直接開いたタブには中継ページが無いため。
  - 中継ページを使うポートには、別のタブでプレビューを開く経路を作らない。
- ポートは origin では識別できないため、中継ページごとの `contentWindow` で識別する。
- 中継ページは、ツールページの origin をクエリから受けない。固定の一覧（本番 `https://play.fukuemon.dev`、開発 `https://dev-play.fukuemon.dev`）に含まれる origin から最初のメッセージを受けたときに、その origin を確認済みとして使う。
- Worker は、中継ページに `Content-Security-Policy: frame-ancestors` を返し、ツールページとそれを埋め込む記事の origin だけを祖先にできるようにする。
  - 本番は `https://play.fukuemon.dev https://fukuemon.dev`、開発は `https://dev-play.fukuemon.dev https://dev.fukuemon.dev` である。`frame-ancestors` は全ての祖先を照合するため、記事の origin が無いと記事の埋め込みで表示されない。
  - 記事の origin からのメッセージは受けない。
- スコープ外の URL（絶対パスのリンク遷移とリダイレクト、`history.pushState` 後の再読み込み）は Worker に届く。
  - Worker は、`Referer` が同じ origin の `/__uk/<port>/` か `/__relay/<port>` なら、`/__uk/<port>/<path>` へ 307 で戻す。
  - `Referer` でポートが決まらない iframe の `GET` 遷移には、404 の HTML を返す。ほかのメソッドは本文を失うため戻さない。HTML のスクリプトは親の中継ページの `/__relay/<port>` を読み、`/__uk/<port>/<path>` へ `location.replace` する。親が中継ページでないときは何もしない。
- Service Worker は、`destination` が `iframe` でない遷移を 403 にする。タブで開く遷移のほか、ゲストの `<object>`、`<embed>`、`<frame>` の文書も表示しない。
  - レスポンスには `frame-ancestors 'self'` とツールの origin、記事の origin を追加する。Worker はこの値を `/__uk/sw.js` の先頭で渡す。
- 中継ページが受けるメッセージは、確認済みのツールページの `window.parent` からのものと、中継ページ内のプレビュー iframe の `contentWindow` からのものだけにする。ツールページが受けるメッセージは、開いた中継ページの `contentWindow` からのものだけにする。
- プレビューの origin に置くのは Service Worker と中継ページだけで、シークレットは置かない。
- `isPreviewUrl` が https と別の origin を確認する条件は変えない。
- 自己署名証明書の https の別 origin と Chrome の試作では、COEP、複数のポート、絶対パスのサブリソース（`clientId` からポートを決める）、HMR の WebSocket、コンソールの 2 段転送が動作する。
- `apps/preview` の実装は、ローカル環境の http の 2 つの origin と Playwright の Chromium、Firefox、WebKit で、中継と遷移が動作する。ツールページは模擬ページであり、https と実際の Safari では未確認。

##### HTTP のリクエストと Cookie

ツールページは、プレビューのリクエストを `vm.connect` の上の HTTP/1.1 で送る。  
`vm.fetch` は、ブラウザの `Request` と `Response` が `Cookie` と `Set-Cookie` を落とすため使わない。  
HTTP の解析は unkernel の `fetchOver` に任せる。  
`src/unkernel/http-client.ts` はリクエストに `Cookie` 行を追加し、レスポンスのヘッダ部から `Set-Cookie` を取り出す。

- 1 つのリクエストに 1 つの接続を使い、`Connection: close` と `Accept-Encoding: identity` を送る。
- リクエストヘッダは、Fetch 仕様で禁止されたもの（`cookie`、`origin`、`referer`、`sec-` で始まるものなど）を渡さない。
- `gzip`、`x-gzip`、`deflate` で圧縮されたレスポンスは展開し、ほかの `Content-Encoding` は 502 にする。
- レスポンスのヘッダ部は 64 KiB、展開後の本文は 64 MiB、全体は 30 秒を上限にする。
  - 上限の超過と途中で切れたレスポンスは 502 になる。30 秒を超えたリクエストには応答を返さず、Service Worker が 504 を返す。
  - プレビューの origin へ返す失敗時の文言は固定で、レスポンスヘッダの値を含めない。
- リクエストの `cookie` は破棄し、保管した Cookie だけを付ける。レスポンスの `Set-Cookie` は、保管してから全て除く。
- Cookie は `src/unkernel/cookie-jar.ts` がメモリに持つ。`Path`、`Expires`、`Max-Age` は RFC 6265 のとおりに扱う。
  - パスは、`/__uk/<port>` を除いたゲストのパスで比較する。
  - `Domain` は `localhost`、`127.0.0.1`、プレビューのホスト名だけを受ける。
  - `Secure` の Cookie も送る。ゲストへの接続はページ内で閉じるため。
  - 名前と値で 4,096 バイトを超えるものは破棄し、50 件を超えたら作成順の古いものから破棄する。
  - 出典: [RFC 6265](https://www.rfc-editor.org/rfc/rfc6265#section-5)
- ステータスが 301、302、303、307、308 で、`/` で始まり `//` で始まらない `Location` は、`..` を解決してから `/__uk/<port>` を前に追加する。`/__uk/<port>/` で始まるものには追加しない。

##### ポートと中継ページの選び方

Service Worker は、同じ origin の全てのタブで 1 つである。  
リクエストごとに、ポートと中継ページを次のとおり選ぶ。

- ポートは、URL の `/__uk/<port>/`、リクエストしたクライアント、`Referer` の順に決める。クライアントのポートは、記憶した経路があればそのポート、無ければクライアントの URL から読む。
- 中継ページは自分の URL に `?r=<乱数>` を付ける。中継ページには `Referrer-Policy: same-origin` を返し、内側の iframe の最初の遷移の `Referer` にこの値が載るようにする。
- 一度選んだ中継ページは、リクエストしたページの `clientId` ごとに、中継ページのクライアント ID で記憶する。
  - 記憶した中継ページが無くなったときは、別のページに渡さず 504 にする。
  - 遷移リクエストに遷移元の `clientId` があるときは、遷移先も同じ中継ページにする。
- Service Worker は、記憶した `clientId` を `{ type: "relay:claim", clientIds }` で中継ページに通知する。遷移では遷移先の `resultingClientId` も通知する。
  - 中継ページは、通知された ID を新しいものから 1000 件まで記憶し、`relay:who` の応答の `clientIds` に含める。
  - リクエストを出したページの ID を通知するのは、そのページの URL が渡す先と同じポートの `/__uk/<port>/` を持つときだけ。`resultingClientId` にはこの条件を付けない。
  - URL が `/__uk/` の外にあるページの ID は、どの中継ページも記憶していなければ結び付け直さない。通知された ID が 1000 件を超えて忘れられたページが当たる。
  - `blob` の URL の Worker と `srcdoc` の iframe の ID も結び付け直さない。これらのクライアントからの、URL にポートが無いリクエストは 404 になる。
- 記憶していない `clientId` のリクエストでは、中継ページに `relay:who` で問い合わせる。
  - URL が `/__uk/<port>/` を持つときは、そのポートの中継ページだけに問い合わせる。1 つ以下なら問い合わせずに進む。
  - URL からポートが分からないときは、ポートを決める前に全ての中継ページに問い合わせる。
  - その ID を持つと答えたページがあれば、そのページとポートを選び直して記憶する。この選び方は、以下の `?r=` と URL の一致より先である。
  - 持つページが答えた時点で進む。どのページも持たないときは、全ての応答を最大 30 秒待ってから以下の順で選ぶ。
- 同じポートの中継ページが 1 つのときは、問い合わせずにそれを選ぶ。
- 同じポートの中継ページが複数あり、`Referer` に `?r=` があるときは、その識別子のページにだけ渡す。応答は 30 秒まで待ち、一致するページが無ければ 504 にする。
- `?r=` が無いときは、内側の iframe の URL（ハッシュを除く）が `Referer` と一致するページ、どれも一致しなければ最後のページを選ぶ。

次の場合は、別のタブにリクエストが渡ることがある。

- 同じポートを 2 つのタブで開いた状態で、プレビュー内のページが遷移か再読み込みを行う。
  - 遷移元の `clientId` が遷移リクエストに載るのは、確認した 3 つのブラウザのうち Chromium だけ。Firefox と WebKit は内側の iframe の URL で識別するため、同じ URL を表示するタブではどちらか一方に決まる。
  - `history.pushState` 後の再読み込みでは、遷移元が戻るための HTML ページに替わり、そのページの ID はどの中継ページも持たない。Chromium でも遷移元を引き継げない。
  - Firefox は `history.pushState` 後の再読み込みの `Referer` に前の URL を残すため、別のタブが前の URL を表示していると、そのタブになる。
- ブラウザが Service Worker を停止した後に、`clientId` の無い遷移リクエストが届く。記憶した ID で識別できないため、停止していないときと同じく `?r=` と URL で選ぶ。
- プレビュー内の入れ子の iframe がリクエストを送る。

Service Worker の停止後に元の中継ページへ届くことは、ローカル環境の Chromium と Firefox で確認した。  
WebKit で停止させた後の動作は未確認。

ほかのサイトがプレビューの URL を iframe で開くと、`frame-ancestors` で表示は止まる。  
リクエストがゲストに届くかは、ブラウザのストレージ分割に依存する。  
ストレージを分割するブラウザでは、別のサイトの iframe から Service Worker に届かない。  
同じサイトのページが開く iframe からのリクエストは、ゲストに届く。

差し替えた WebSocket の `bufferedAmount` は、`Blob` の変換を待つデータと、閉じ始めた後の `send` のバイト数である。

##### 中継のメッセージ

中継ページとツールページの間のメッセージは、`apps/preview/src/protocol.ts` の型に合わせる。  
ツールページは、送信元の中継ページの `contentWindow` でポートを識別する。

| 向き          | メッセージ                                                           | 添える MessagePort で送受信する内容                                 |
| ------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| ツール → 中継 | `{ type: "preview:open", url }`                                      | なし                                                                |
| 中継 → ツール | `{ type: "preview:loaded" }`                                         | なし                                                                |
| 中継 → ツール | `{ type: "preview:request", method, path, headers, body, navigate }` | ツールが返す `{ status, statusText, headers, body }` か `{ error }` |
| 中継 → ツール | `{ type: "preview:ws-open", path, protocols }`                       | 下の WebSocket のメッセージ                                         |
| 中継 → ツール | `{ type: "fukuemon:console", ... }`                                  | なし                                                                |

- `path` は、`/__uk/<port>` を除いた、`/` で始まるゲストのパスとクエリである（例: `/src/main.tsx?t=123`）。
- `headers` は `[string, string][]`、`body` は `ArrayBuffer` か `null` である。`body` は Transferable として渡す。
- `navigate` は遷移リクエストのときに `true` にする。ツールページは、`navigate` が `true` で、レスポンスが UTF-8 か `charset` 指定の無い `text/html` のときだけ、コンソール記録のスクリプトを挿入する。`navigate` が `false` のとき（省略された場合を含む）は、レスポンスを書き換えない。
  - 挿入する位置は `<head>` の直後、無ければ doctype の直後、どちらも無ければ先頭である。コメント内の `<head>` と doctype は数えない。
- 本文はまとめて 1 回で送り、ストリーミングしない。Server-Sent Events のように終わらないレスポンスは扱えない。
  - 本文と時間の上限は、[HTTP のリクエストと Cookie](#http-のリクエストと-cookie)にある。
- 中継ページが無いか、30 秒で応答が無いときは Service Worker が 504 を返す。`{ error }` または形式の異なる応答には 502 を返す。
- WebSocket の MessagePort で送受信するメッセージは次のとおり。
  - ツールが送る: `{ type: "open", protocol }`、`{ type: "message", data }`、`{ type: "close", code, reason }`
  - プレビューが送る: `{ type: "send", data }`、`{ type: "close", code, reason }`
- `data` は文字列か `ArrayBuffer` である。ツールの `close` に `code` が無いときは異常終了（1006）にする。
- 差し替える WebSocket は、プレビューの origin と同じホストへの接続だけ。

#### Vite の起動と `vite build`

Vite のサーバーが応答するまでは、事前バンドルがあっても約 7.4〜7.9 秒（無制限）かかる。  
受け入れる値として扱い、起動中の段階（ディスクの取得、カーネルの起動、Vite の起動）を画面に出す。

- `npm run <script>` のスクリプトが単純な `vite ...` で、Vite の実行ファイルがあるときは、`node node_modules/vite/bin/vite.js` で直接起動する。シェルが解釈する文字、`pre` と `post` のスクリプトがあるときは `npm` のまま起動する。
  - 直接起動では、`npm` が追加する環境変数（`npm_package_version`、`npm_lifecycle_event` など）が渡らない。`vite.config` がこれらを読むプロジェクトでは値が `undefined` になる。
- 事前バンドルは Vite の起動から描画までを約 1.0〜1.6 秒縮め、応答までの約 7.4 秒の大半は残る。
- 残る時間の内訳は未確認。短縮の候補はゲストの Node の CPU プロファイル（`--cpu-prof`）と `NODE_COMPILE_CACHE` による読み込みの確認で、採用するかは実測で決める。
- `vite build` が 2 ディスクの構成で動作するかは未確認。ディレクトリの `rename(2)` は `redirect_dir=on` で通る。

#### ゲストの操作と監視

- `files.list` は、BusyBox の `find` の `-exec echo` で種別と名前を 1 行ずつ `vm.exec` から読む。
  - BusyBox の `find` に `-printf` が無いため。
  - 改行を含む名前は扱わない。
- ポートの検出は `/proc/net/tcp` と `/proc/net/tcp6` を 250 ms ごとに読んで差分を通知する。`::` で待ち受けるポートは `tcp6` にだけ現れる。検出は HTTP のレスポンスより約 0.7〜1.0 秒早い。
- `startScript` のプロセスは標準出力だけを返し、標準エラーはページのコンソールに出す。
- ファイルの変更は、ゲストの Node で動かす `guest/watch-files.cjs` が通知する。`node_modules` 配下はパッケージのディレクトリまでを監視する。

## Constraints

- 製品のコードで `unkernel` とそのサブパスを直接 import するのは、`src/unkernel/index.ts` と `src/unkernel/kernel.ts` に限る。それ以外のファイルからの直接 import は、テストと `src/test/` のテスト用の偽物を除いて Oxlint が止める。
- テストを含む `src/guest/` は、`require()` による読み込みも含め、直下、`unkernel/`、`unkernel` を読み込まない。
  - Oxlint が止めるのは `import` 文、再 export、文字列を渡す `import()` に限る。
  - この規則は `require()` の呼び出しを調べない。`src/guest/` の製品のファイルは `.cjs` で、モジュールの読み込みに `require()` を使う。
- `guest/` のファイルは、実行環境が Node のプロセスを動かすことを前提にしている。Node のプロセスを持たない実行環境に差し替えるときは、`unkernel/` に加えて `guest/` も修正する。
- React と、workspace のどの package にも dependencies で依存しない。
- unkernel は JSPI と cross-origin isolation を要する。
  - ADR: [node-runtime-with-unkernel](adr/node-runtime-with-unkernel.md)
- 配信するイメージは書き換えず、更新は新しいパスに置く。同じパスで `ETag` と `Last-Modified` が変わると、Range で取り寄せた断片が異なるバージョンのものになるため。
- 同じ origin のプレビューは、ポートが違っても互いの保存領域に届く。
- unkernel のプレビューは Cookie の `SameSite` を判定しない。ほかのページが開いた iframe からのリクエストにも、保管した Cookie が付く。`SameSite` の動きを見せる教材には使えない。
- サーバーが設定した Cookie と `document.cookie` は互いに見えない。
- `__Host-` と `__Secure-` の接頭辞の条件、`Partitioned`、有効期限の 400 日の上限は確認しない。
- WebSocket のハンドシェイクには、保管した Cookie が付かない。
- `fetch` の `credentials: "omit"` は区別せず、Cookie を付ける。
- `http://localhost:<port>/` の形の絶対 URL の `Location` は書き換えない。
  - ADR: [preview-on-sibling-origin](adr/preview-on-sibling-origin.md)

## Open Questions

- プロセスの終了が最後の出力より先に届くかは確認していない。
- R2 と Worker が、強い `ETag`、`Last-Modified`、`Range`、CORS を実際のヘッダで満たすかは未確認。[イメージの配信](#イメージの配信)
- プレビューの中継が、実際の証明書の別 origin、記事の埋め込み、製品版の Safari と Firefox で動作するかは未確認。[プレビューの origin](#プレビューの-origin)
- 負荷の後にディスクの使用中が残る理由は未確認。[OPFS ディスクの識別と破棄](#opfs-ディスクの識別と破棄)
- `/work` を tmpfs にして `node_modules` の overlay を載せる構成で、Vite の事前バンドルが再利用され、HMR が動作するかは未確認。[unkernel の実装](#unkernel-の実装)
- `vite build` の可否と、Vite の応答までの約 7.4 秒の内訳は未確認。[Vite の起動と `vite build`](#vite-の起動と-vite-build)
- headless でない Chrome、Safari、Firefox と、ワーカー内の JSPI が無い環境での挙動は未確認。
- 20 Mbps で Vite の応答が 11〜12 秒に延びる理由は未確認。
- 30 秒の起動上限（`BootError` の `timeout`）に、ディスクの取得を含めるかは未決定。
