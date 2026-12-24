---
type: feature-design
title: Node の実行環境
description: WebContainers で訪問者の Node と npm を動かし、ファイル、プロセス、ポート、HTTP とコンソールの記録を store と関数で公開するパッケージの目的、範囲、構成、制約
status: draft
governs:
  - packages/node-runtime/
verified_commit: unverified
---

# Node の実行環境

## Purpose

`@fukuemon/node-runtime` は、訪問者の Node と npm を、ブラウザの中の WebContainers で動かす。  
画面には、記録を store で、操作を関数で公開し、WebContainers の API を見せない。  
実行の方式を差し替えるときに、直すのを `src/webcontainer/` だけにするためである。

- packages/node-runtime の ADR: [Node と npm の実行環境を unkernel（v0.3 系）へ寄せて最適化する](adr/node-runtime-with-unkernel.md)

- packages/node-runtime の ADR: [実行環境が足すファイルを訪問者の作業ディレクトリの外に置き、preload を NODE_OPTIONS で渡す](adr/runtime-files-outside-workdir.md)

- ルートの ADR: [HTTP の流れとコンソールを、実行環境の中の preload とプレビューのスクリプトで記録し、記録の行を端末に出さない](../../docs/adr/record-http-and-console.md)

## Scope

持つもの。

- 画面との境界の型 `NodeRuntime` と、起動の関数 `bootNodeRuntime`
- WebContainers に依る処理を閉じる型 `RuntimeBackend` と、その実装（`src/webcontainer/`）
- 実行環境の中の Node とプレビューのページで動くファイル（`src/guest/`）
- 記録の行を出力から抜き出し、store に入れる処理
- 実行環境が足すファイルと、プロセスに渡す環境変数

持たないもの。

- いつ起動し、いつ起動し直し、いつ保存するか。[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#起動から実行まで)の `src/features/node-workspace/` が持ち、保存は同じ文書の[保存](../../apps/playground/DesignDoc.md#保存)にある。
- DB の接続の中継。[@fukuemon/runtime-bridge](../runtime-bridge/DesignDoc.md) が持つ。
- 記録の表示。`apps/playground` のペインと `@fukuemon/ui` が持つ。

## Structure and Flow

### ディレクトリ

```text
packages/node-runtime/src/
  *.ts            NodeRuntime の型、bootNodeRuntime、store、記録の行を抜き出す処理（record-lines.ts）
  webcontainer/   RuntimeBackend の実装。@webcontainer/api を import するのは、ここだけ
  guest/          実行環境の中の Node とプレビューのページで動くファイル（preload、プレビューに入れるスクリプト）
```

- 直下は、`webcontainer/` の実装を `bootNodeRuntime` の 1 か所だけで import する。
- `webcontainer/` が直下から import するのは、型、定数（`DATABASE_SOCKET_PATH`）、エラークラス（`PathNotFoundError`）だけである。
- `guest/` は、直下と `webcontainer/` を import しない。直下と `webcontainer/` は、`guest/` のファイルを文字列（`?raw`）として読み込み、実行環境に書くか、プレビューに入れる。値の木に写す処理（`guest/console-value.cjs`）は、preload とプレビューのスクリプトが共有する。
- `guest/` の型は、Node の型を読む `tsconfig.node.json` で確認する。

### NodeRuntime

型は `src/types.ts` にある。

- `NodeRuntime` は、ファイル（`files`）、プロセス（`processes`）、ポート、HTTP の記録、コンソールの記録の store と、操作の関数を持つ。store と関数が渡すデータは、シリアライズできる素の値だけにし、`@webcontainer/api` の型を含めない。
- `bootNodeRuntime` は、初期ファイルと、DB を使うか（`database`）を受け、起動の Promise を返す。30 秒で終わらないときは `BootError`（`timeout`）で失敗し、後から起動したインスタンスを破棄する。失敗は、理由（`crossOriginIsolated` が `false`、ブラウザに JSPI が無い、30 秒で終わらない、そのほか）を持つ。
- `database` が `true` のときは、訪問者のプロセスに DB の接続先の環境変数と、終了させない preload を渡す。PGlite と DB の状態は持たない。
- `startScript` は、スクリプトを作業ディレクトリの外に書き、`node` で起動する。`processes.list` に入れず、環境変数を渡さず、端末を付けない。`@fukuemon/runtime-bridge` が中継のスクリプトを起動するのに使う。
- `files.readAll` は、作業ディレクトリのファイルを、パス、種別、サイズ、テキストの中身で返す。`exclude` に当たるパスは読まず、`maxBytes` を超えるものとテキストとして読めないものは `text` を `null` にする。`limit` を超えた時点で `ReadLimitError` で失敗する。同時に読むのは、ツリーの全体で 32 個までにする。
- ツリーの store は、`node_modules` の下を、パッケージのディレクトリまでにする。中身まで出すと、項目が数千になるためである。
- `ports` は、中継のページの窓を backend に登録する `attachPreview(port, contentWindow)` を持つ。返す関数を呼ぶと登録を解除する。`createNodeRuntime` が backend へ委譲し、`src/webcontainer/` では何もしない。
- 起動の引数は、省略できる `onStage`（`disk`、`kernel`）と `onNotice` を持つ。
  - `onNotice` の値は、`packages-reset`、`packages-reset-after-failure`、`not-persisted`、`not-persisted-browser` の 4 つである。
  - `onStage` と `onNotice` を呼ぶのは `src/unkernel/` だけである。
  - `packages-reset` は版の変更で、`packages-reset-after-failure` は起動の失敗の後の起動で、追加のパッケージが消えたことを知らせる。
  - 残りの 2 つは追加のパッケージが保存されないことを知らせ、`not-persisted` は別のタブの使用中、`not-persisted-browser` はブラウザがディスクを開かせないとき（シークレットウィンドウなど）である。
- `bootUnkernelRuntime` は、`createUnkernelBackend` が作った backend で起動する。2 つの関数は、subpath export `./unkernel` が公開する。`apps/playground` でこの subpath を import するのは、`src/features/node-workspace/runtime-backend.adapter.ts` だけである。

### RuntimeBackend

直下と実装（`webcontainer/`、`unkernel/`）の間は `RuntimeBackend`（`src/backend.ts`）で分ける。

| 処理              | `webcontainer/` が持つこと                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isSupported`     | `crossOriginIsolated` の判定。`Promise` で、起動できないときは理由（`not-isolated`）を返す                                                                               |
| `boot`            | WebContainers の起動、初期ファイルと `guest/` のファイルの書き込み、プレビューに入れるスクリプトの登録。登録できなくても、プレビューの記録が欠けるだけなので起動を続ける |
| `spawn`           | `NODE_OPTIONS` と環境変数の組み立て。`internal` のプロセスには渡さない                                                                                                   |
| `spawnShell`      | 起動するシェルのプログラムの決定                                                                                                                                         |
| `ports`           | 待ち受けたポートの通知、iframe の `sandbox` と `allow` の値、ポートの URL を書くファイルの更新                                                                           |
| `previewMessages` | プレビューからの `postMessage` の受信。待ち受けているポートの URL と同じ origin のメッセージだけを渡す                                                                   |
| `files`           | 一覧、バイト列での読み込み、書き込み、変更の通知。パスが無いときは `PathNotFoundError`（`message` の `ENOENT:` で見分ける）                                              |

- 直下は、store、記録の行を抜き出す処理、30 秒の判定、プレビューの URL の確認、`startScript` を持つ。
- 直下は、URL が `https:` で、ツールのページと別の origin のポートだけを `ports` の store に入れる。同じ origin のページを `allow-same-origin` の iframe で開くと、プレビューのスクリプトがツールのページを操作できるためである。
- ポートが `relayUrl` を持つときは、`relayUrl` も同じ条件を満たし、`url` と同じ origin であるものだけを入れる。
- `previewTargetOrigin` は省略できる。プレビューのスクリプトの宛先の origin で、省くとツールのページの origin である。
- `isSupported` が 30 秒の上限の後に解決したときは、直下は `boot` を呼ばない。
- 直下は `boot` に `AbortSignal` を渡し、上限を過ぎたら中止にする。`src/unkernel/` は、起点の JSON の取得、ロックの取得、カーネルの起動（起動し直しを含む）の前後で中止を確認し、中止したときはカーネルを止めてロックを放す。
- 両方の実装が訪問者のプロセスに渡す環境変数は、`src/env.ts` が作る。

### 記録

- preload は、記録の行の先頭にプレフィックス（HTTP は `@@fd:http `、コンソールは `@@fd:console `）を付けて標準出力に書く。直下の `record-lines.ts` が、プロセスの出力からその行を抜き出して store に入れ、残りを端末に渡す。
- 行が途中で切れて届いたときは、改行がそろうまで端末に渡さない。チャンクの末尾がプレフィックスの先頭の数文字のときは 50 ms 待つ。プレフィックスから 4 MB を超えても改行が来ないときは、記録の行でないとみなす。
- コンソールの記録（`guest/console-trace.cjs`、`guest/preview-console.cjs`）は、`console.debug` から `console.error` までの 5 つを包み、引数を値の木に写す。
  - getter、`toJSON`、Proxy のトラップは実行しない。訪問者のコードを、記録のために実行しないためである。例外と上限の値は `guest/console-value.cjs` にある。
  - 書式指定子（`%s`、`%o`）は解釈せず、引数をそのまま記録する。プレビューの捕捉されなかった例外と、処理されなかった Promise の拒否は記録しない。
  - preload は、標準出力が端末のときだけ記録の行を書く。パイプやファイルに書くプログラムの出力に、記録の JSON を混ぜないためである。
  - WebContainers のプレビューのスクリプトは、ツールのページの origin を宛先にして `window.parent` へ送る。
  - `previewConsoleScript` に渡す宛先の origin は、backend ごとに決める。WebContainers はツールのページの origin、unkernel はプレビューの origin である。
  - unkernel のプレビューのスクリプト（`preview-console.cjs`）は、`window.top` を使わない。`apps/playground` が記事の iframe に埋め込まれることがあるためである。
  - 送る経路は、プレビューの iframe から `window.parent`（中継のページ）、中継のページから、その `window.parent`（ツールのページ）の 2 段にする。
  - プレビューの iframe は、中継のページと同じ origin なので、宛先を自分の origin にして送る。中継のページは、送り元がプレビューの iframe の `contentWindow` であることを確認してから、確認済みのツールの origin を宛先にして転送する。
- HTTP の記録（`guest/http-trace.cjs`）は、`http.Server` の `emit` を包み、リクエストとレスポンスを 1 行に書く。本文は先頭の 64 KB だけを記録する。
  - 実行環境の中のサーバーへの `fetch` に、送信元を示すヘッダ `x-playground-from` を足す。外のサーバーへの `fetch` と、origin が変わるリダイレクトの先には送らない。
- 記録の行は訪問者のプログラムも出せるので、読む側は形と大きさを確認し、合わないものを捨てる。
- store は件数に上限を置き、古い記録を消す。プロセスの出力は 1 つにつき 1 MB、コンソールの記録は 1000 件、HTTP の記録は 500 件である。

### 実行環境が足すファイルとプロセス

- preload、`startScript` のスクリプト、ポートの URL を書くファイル（`/tmp/fukuemon-playground/ports.json`）は、作業ディレクトリの外の `/tmp` の下に置く。
- `start` で起動するプロセスとシェルには、次の環境変数を渡す。
  - `NODE_OPTIONS`: preload ごとの `--require <絶対パス>`。HTTP とコンソールの preload はいつも、終了させない preload は DB を使うときだけ足す。
  - `PLAYGROUND_PORTS_FILE`: ポートの URL を書くファイルのパス。
  - DB を使うときは、`PGHOST`、`PGUSER`、`PGDATABASE`、`DATABASE_URL`。

### unkernel の実装

`RuntimeBackend` の unkernel 版は `src/unkernel/` にある。  
unkernel を import するのは `kernel.ts` と `index.ts` で、ほかは仮想マシンの操作を型 `Vm`（`vm.ts`）で受ける。  
教材の ID、イメージの URL、プレビューの origin は、`createUnkernelBackend` の引数で受ける。

registry の応答の Edge のキャッシュは未実装である。

- 起動の設定は、`unkernel-smp.wasm`、`cpus=4`、`memoryMiB=1536`、worker モード、HTTP ディスクの `cacheTurns: true` と `chunkSize: 4 MiB` にする。
- ディスクは、読み取り専用の OS `pruned.erofs` と、教材ごとの読み取り専用の `nm-pb.erofs`、書き込みを受ける OPFS の永続ディスクの 3 つにする。
- `/work` は tmpfs にし、起動のたびに `bootNodeRuntime` が受けたファイルを書く。訪問者のファイルのうち IndexedDB に保存しないもの（`.env` などのシークレット、ビルドの出力、上限を超えたファイル）を、永続ディスクに残さないためである。
  - ADR: [訪問者のファイルを埋め込みの ID ごとに IndexedDB に保存し、シークレットのファイル、ビルドの出力、.git、リンクを除き、上限を付ける](../../apps/playground/adr/save-visitor-files.md)
- `nm-pb.erofs` は、`/work/node_modules` に `redirect_dir=on` の overlay で載せる。upper と work は永続ディスクの `/data/nm-upper` と `/data/nm-work` に置く。ディスクを付けずに起動したときは、tmpfs の `/run/nm-upper` と `/run/nm-work` に置く。
- 起動のたびに、tmpfs、EROFS、overlay のマウントをホストから `vm.exec` で流す。マウントだけを `root` で実行し、最後に `/work` と `/work/node_modules` の持ち主を標準の `user`（uid 1000）にする。
- `nm-pb.erofs` は、中のファイルの持ち主を uid 1000 にして作る。overlay の下の層のディレクトリとファイルは、この持ち主のまま見えるので、root の持ち物にすると `npm install` が書き換えられない。
- 訪問者のプロセス、ファイルの操作、実行環境が足すファイルの書き込みは、`user` を指定せず、標準の `user` で実行する。
- 自動の `npm install` は `--ignore-scripts` を付けて流し、registry の応答は Edge でキャッシュする。\
  `--ignore-scripts` は `apps/playground` が付ける。
- 入っている依存（`node_modules/.package-lock.json`）が作業ディレクトリのロックファイルと一致するときは、自動の `npm install` を省く。省く条件は `apps/playground` が決める。
  - ADR: [Node は単独のページを開くと起動し、記事ではコードに触れるか、実行するか、ターミナルに入力すると起動する](../../apps/playground/adr/node-runtime-boot.md)
- ブラウザの対応は `checkSupport()` で確認し、JSPI が無いときは起動せずに案内を出す。

#### イメージの配信

イメージは、`shell.fukuemon.dev` の Worker が R2 のバケットから返す。  
バケットと Worker は、シェルのペインと共有し、イメージのファイルは共有しない。

- ADR: [シェルのペインを、入れ済みの Alpine のイメージで unkernel で動かし、外への HTTP を許したホストだけを取りに行く Worker で通す](../../docs/adr/shell-pane-with-unkernel.md)

| パス（`/images/` の下）                       | 中身                                                         | `Cache-Control`                       |
| --------------------------------------------- | ------------------------------------------------------------ | ------------------------------------- |
| `os/node/<os-id>/pruned.erofs`                | 教材で共有する OS のイメージ                                 | `public, max-age=31536000, immutable` |
| `nm/<material-id>/<nm-id>/nm-pb.erofs`        | 教材ごとの `node_modules` と事前バンドル                     | `public, max-age=31536000, immutable` |
| `kernel/<unkernel-version>/unkernel-smp.wasm` | Brotli で圧縮したカーネル                                    | `public, max-age=31536000, immutable` |
| `node/<material-id>.json`                     | 現在の `os-id`、`nm-id`、サイズ、SHA-256、`NOTICE.md` のパス | `no-cache`                            |

- `<os-id>` と `<nm-id>` は、元の版と SHA-256 の先頭 8 桁から作る。ファイルは書き換えず、更新は新しいパスに置く。
- `<material-id>` は、サンプルでは `sample` の ID、記事の教材では埋め込みの ID の `/` を `.` に替えた値にする。
  - この対応は、`apps/playground` の `src/domain/project/material-id.ts` が持つ。
- 起動の起点は `node/<material-id>.json` だけにする。ファイルのパスは、この JSON から決める。
- Worker は、`immutable` なパスの単純な `GET` を、事前 `head` なしの R2 `get` 1 往復で返す。
  - 対象は `If-None-Match` と `If-Range` が無く、`Range` 無しか `bytes=start-end`・`bytes=start-` の要求である。
  - `HEAD`、`no-cache` の JSON、条件ヘッダ付き、suffix Range や不正な `Range`、`get` 失敗時は `head` を先に読む。
  - `head` 経由では、大きさと `httpEtag` と `uploaded` から `If-None-Match`、`Range`、`If-Range` を Worker が判定する。
  - どちらの経路でも `httpEtag` を強い `ETag`、`uploaded` を `Last-Modified` で返す。`Range` には 206、範囲外には 416 で答える。
  - `head` 経由の本文は、決めた範囲と `onlyIf.etagMatches`（`head` で読んだ ETag）を付けた R2 の `get` で読む。
  - `head` と `get` の間にオブジェクトが入れ替わって `get` が本文を返さないときは、`head` から 1 回だけやり直す。
  - やり直しでも入れ替わっていたときは、`Retry-After: 1` と `Cache-Control: no-store` を付けた 503 を返す。
- `.erofs` は zstd で圧縮済みなので、`application/octet-stream` で返し、`Content-Encoding` を付けない。付けると `ETag` が弱くなるか、`Range` のバイト位置が圧縮後の位置になる。
  - 出典: [Cloudflare: Using ETag Headers with Cloudflare](https://developers.cloudflare.com/cache/reference/etag-headers/)
- カーネルは、Brotli 済みのファイルを `Content-Type: application/wasm` と `Content-Encoding: br` で返す。
- play の origin から読むので、CORS のヘッダを返す。
  - `Access-Control-Allow-Origin` に、play の origin を返す。
  - `Access-Control-Allow-Headers` に、`Range`、`If-Range`、`If-None-Match` を入れる。
  - `Access-Control-Expose-Headers` に、`ETag`、`Last-Modified`、`Content-Range`、`Content-Length`、`Accept-Ranges` を入れる。
  - `Access-Control-Max-Age` で、preflight の結果を保持させる。
  - 出典: [Cloudflare R2: Configure CORS](https://developers.cloudflare.com/r2/buckets/cors)
- カーネル、BusyBox、Alpine のパッケージ、`node_modules` の依存は、GPL-2.0-only を含む複数のライセンスで配る。イメージを作るスクリプトが、各 ID の隣に `NOTICE.md` と `sbom.json`（パッケージ名、版、ライセンス、ソースの入手先）を作る。プレイグラウンドのライセンスのページが、この 2 つと unkernel のソースのタグと Alpine のソースの場所へリンクする。
  - 出典: [unkernel の THIRD-PARTY.md](https://github.com/pithings/unkernel/blob/main/THIRD-PARTY.md)

#### OPFS ディスクの識別と破棄

OPFS のディスクが持つのは、`node_modules` への書き込み（`nm-upper`）と、ルートへの書き込み（npm のキャッシュなど）だけである。  
訪問者のファイルの正は IndexedDB で、ディスクはイメージから作り直せる派生物になる。

```mermaid
sequenceDiagram
  participant T as ツールのページ
  participant L as Web Locks
  participant S as IndexedDB の記録
  participant U as unkernel

  T->>S: ① 最後に使ったディスクの name と version を読む
  T->>T: ② node/{material-id}.json から version（os-id と nm-id）を決める
  T->>L: ③ material-id のロックを ifAvailable で取る
  alt ロックを取れない（別のタブが使っている）
    T->>U: ディスクを付けずに起動する
    T-->>T: node_modules への書き込みが保存されない旨を画面に出す
  else ロックを取れた
    T->>U: ④ 同じページの再起動と、version が違うか記録が無いときは、新しい世代のディスクを開く。それ以外は記録のディスクを開く
    U-->>T: 起動した
    T->>S: ⑤ 開いたディスクを記録する
    opt 古いディスクが残っている
      T->>U: ⑥ resetDataDisk で古いディスクを消す
      T-->>T: version が変わったか、起動の失敗の後にディスクを捨てたときは、追加のパッケージを入れ直す旨を 1 回出す
    end
  end
```

※ 丸数字は、ロックを取れたときに通る順を表す。

- ディスクの `name` は `node-<material-id>~<世代>`、`version` は `<os-id>.<nm-id>` にする。世代は 1 から始め、同じページでの再起動と版の変更で 1 つ進める。起動に失敗した後の起動も、同じページでの再起動に数え、失敗した起動で開いたディスクは、次に成功した起動の後に消す。
- unkernel は、OPFS のディスクを開けないときも起動し、`kernel.disks` の該当ディスクを `persistent: false` にして、理由を `notice` に入れる。`src/unkernel/` は、この値で保存できるかを判定する。
- `notice` が使用中を示すときは、カーネルを止めて `exited` を待ってから、同じディスクで起動し直す。起動し直しは 2 回までで、直前の起動と同じ時間がかかると最初の起動から 15 秒を超えるときは始めない。使用中の起動は 1 回に約 5 秒かかり、30 秒の起動の上限に残りを残すためである。
- 使用中だったときは、起動し直しが成功しても失敗しても、前の `vm.stop()` と `exited` の時間、かかった時間、起動し直した回数をコンソールに記録する。
- ディスクが永続でないまま起動するときは、ディスクを記録せず、古いディスクも消さず、overlay の upper と work を tmpfs に置いて知らせる。
- ロックは、ツールのページが起動から終了まで持つ。別のタブが持っているときは、ディスクを付けずに起動する。OPFS のディスクには、スナップショットのモードが無いためである。
- ディスクを付けないタブは、`node_modules` の overlay の upper と work を tmpfs に置く。追加で入れたパッケージは、そのタブを閉じると消える。
- 古いディスクは、新しいディスクの起動に成功してから消す。消せなくても起動は続け、次の起動で消し直す。
- 版が変わったときは、`/data/nm-upper` だけを残さず、ディスクごと消す。lower を変えた overlay の upper は、動作が保証されないためである。
  - 出典: [Linux kernel: Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html)
- 版が変わったときに破棄するのは、追加で入れたパッケージ、`.vite` の再生成物、npm のキャッシュだけである。作業ディレクトリのファイルは、tmpfs に起動のたびに `bootNodeRuntime` が受けたファイルを書くので、退避しない。追加で入れたパッケージは、`package.json` から `npm install` で入れ直す。
- 同じページでは、同じ名前のディスクを開き直さず、世代で名前を変えて開く。`vm.stop()` と `exited` の後でも、負荷の後に前のカーネルがディスクの排他ハンドルを持ち続けると、使用中になるためである。
  - ハンドルを持ち続ける理由は未確認である。
- 同じページの再起動でも古い世代のディスクを消すので、追加で入れたパッケージと npm のキャッシュは、再起動のたびに入れ直す。
- 追加のパッケージが消えた通知は、version が変わったときと、起動の失敗の後に出す。
  - 起動の失敗の後の通知は、ページで起動が一度も完了しないうちに、記録と version が同じディスクを捨てて永続のディスクで起動できたときに出す。
  - 起動が完了した後の起動し直しでは、失敗を挟んでも出さない。
- ページを離れる前に、`vm.sync()`（13〜14 ms）を呼ぶ。呼ばないと、直前の書き込みが失われ、中身が欠けたファイルを読むことがある。
  - 呼ぶのは `src/unkernel/` で、`NodeRuntime` と `RuntimeBackend` の型に同期の操作は足さない。`apps/playground` は同期を意識しない。
  - `files.writeFile` の後は、最後の書き込みから 2 秒（デバウンス）で呼ぶ。`visibilitychange` で隠れたとき、`pagehide` のとき、`teardown` では、すぐに呼ぶ。

#### DB の橋渡し

ゲストの中の中継のスクリプトは、今のまま Node で `/tmp/.s.PGSQL.5432` を待ち受け、`startScript` の標準入出力でページとつなぐ。  
`@fukuemon/runtime-bridge` は変えない。

- `pg` は、終了時に `Terminate` を送ってから接続を閉じる。応答を待つ要求が無い状態で閉じるので、半クローズで応答が失われる恐れは小さい。実際の `pg` での終了時と同時接続の確認は未実施で、実装の前に確認する。
- 同時の接続は、中継のスクリプトが接続の ID で分けている。

#### プレビューの origin

プレビューは、ツールのページと同じサイトの兄弟のサブドメインに置く。ホスト名は、本番が `preview.fukuemon.dev`、開発が `dev-preview.fukuemon.dev` とする。

- ADR: [unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける](adr/preview-on-sibling-origin.md)

```mermaid
sequenceDiagram
  participant T as ツールのページ
  participant R as 中継のページ（プレビューの origin）
  participant F as 中継のページの中のプレビューの iframe
  participant W as Service Worker
  participant G as ゲストの Vite

  T->>R: ① 中継のページを iframe で開く
  R->>W: ② Service Worker を登録する
  T->>R: ③ preview:open でプレビューの URL を渡す
  R->>F: ④ Service Worker が有効になってから URL を iframe の src にする
  F->>W: ⑤ ページと資源を要求する
  W->>R: ⑥ 要求を MessagePort と一緒に渡す
  R->>T: ⑦ postMessage で要求を渡す
  T->>G: ⑧ Cookie を付け、vm.connect の上の HTTP/1.1 で要求する
  G-->>T: 応答
  T-->>R: 応答
  R-->>W: 応答
  W-->>F: COEP と CORP を足し、WebSocket の差し替えスクリプトを入れた応答
  R->>T: ⑨ 内側の iframe の load で preview:loaded を送る
  opt HMR の WebSocket
    F->>R: 差し替えた WebSocket が postMessage で送る
    R->>T: postMessage で渡す
    T->>G: vm.connect でポートにつなぐ
  end
```

※ 丸数字は、毎回通る順を表す。

- Service Worker は、ゲストの応答に `Cross-Origin-Embedder-Policy: require-corp` と `Cross-Origin-Resource-Policy: cross-origin` を足す。ツールのページが cross-origin isolated なので、iframe の文書にも COEP が要る。
- Service Worker が動く前の中継のページの文書にも、Worker が同じ 2 つのヘッダを返す。
- Service Worker は、遷移の応答が UTF-8 か `charset` の指定が無い HTML のときに、WebSocket を `postMessage` に差し替えるスクリプトを足す。コンソールの記録のスクリプトは足さず、ツールのページの側（`src/unkernel/`）が HTML に入れる。
- `/` で始まる `Location` は、ツールのページが `/__uk/<port>` の下のパスに書き換える。[HTTP の要求と Cookie](#http-の要求と-cookie)
- ゲストが `http://127.0.0.1:<port>/x` の形の絶対 URL を `Location` に返すと、プレビューは origin の外へ移動する。
- Worker、Service Worker、中継のページは、`apps/preview` にある。
- ツールのページへ渡す `OpenPort` の `url` は、`https://<プレビューの origin>/__uk/<port>/` にする。ポートはクエリでなくパスに入れ、ツールのページの origin はクエリで渡さない。
  - 中継のページは、Service Worker のスコープの外にある `/__relay/<port>` に置く。Service Worker は `/__uk/` をスコープにし、中継のページの中のプレビューの iframe は `/__uk/<port>/<path>` を開く。
  - `apps/playground` の `toAssignedUrl` は、`port.url` のパスの接頭辞 `/__uk/<port>/` を残し、欄のパスを接頭辞の後ろにつないだ URL を返す。`initialPath` は、接頭辞を除いたパスとクエリを欄に出す。
- `OpenPort` の `relayUrl` は、中継のページの絶対 URL `https://<プレビューの origin>/__relay/<port>` にする。`relayUrl` が無いポート（WebContainers）は、`url` を iframe で直接開く。
- `PortFrame` と中継のページは、次の順でやり取りする。
  1. `PortFrame` の iframe が `relayUrl` を開く。
  2. iframe の `load` で、`PortFrame` は `attachPreview` で窓を登録してから、`{ type: "preview:open", url }` を中継のページの origin を宛先にして送る。`url` は `toAssignedUrl` が返した URL である。
  3. 中継のページは、ページの `load` までに `preview:open` の受信を登録し、Service Worker が有効になるまで `url` を保持してから、内側のプレビューの iframe の `src` に設定する。
     - 中継のページは Service Worker のスコープの外にあり、`navigator.serviceWorker.ready` は解決しないので、登録の結果の `statechange` で `activated` を待つ。
     - `url` は、中継のページと同じ origin で、パスが `/__uk/<そのページのポート>/` で始まるものだけを受ける。
  4. 内側の iframe の読み込みが完了したら、中継のページは `{ type: "preview:loaded" }` をツールのページの origin を宛先にして送る。
  5. `PortFrame` は、開いた中継のページの `contentWindow` と origin の両方が一致する `preview:loaded` を受けたときに、`PREVIEW_TIMEOUT_MS` の判定で読み込みの完了とする。
- 「別のタブで開く」ボタンは、`relayUrl` があるポートでは出さない。直接開いたタブには、中継のページが無いためである。
  - 中継のページを使うポートには、別のタブでプレビューを開く経路を作らない。
- ポートは origin では見分けられないので、中継のページごとの `contentWindow` で見分ける。
- 中継のページは、ツールのページの origin をクエリから受けない。固定の一覧（本番 `https://play.fukuemon.dev`、開発 `https://dev-play.fukuemon.dev`）に含まれる origin から最初のメッセージを受けたときに、その origin を確認済みとして使う。
- Worker は、中継のページに `Content-Security-Policy: frame-ancestors` を返し、ツールのページと、それを埋め込む記事の origin だけを祖先にできるようにする。
  - 本番は `https://play.fukuemon.dev https://fukuemon.dev`、開発は `https://dev-play.fukuemon.dev https://dev.fukuemon.dev` である。`frame-ancestors` は全ての祖先を照合するので、記事の origin が無いと記事の埋め込みで表示されない。
  - 記事の origin からのメッセージは受けない。
- スコープの外の URL（絶対パスのリンクの遷移とリダイレクト、`history.pushState` の後の再読み込み）は Worker に届く。
  - Worker は、`Referer` が同じ origin の `/__uk/<port>/` か `/__relay/<port>` なら、`/__uk/<port>/<path>` へ 307 で戻す。
  - `Referer` でポートが決まらない iframe の `GET` の遷移には、404 の HTML を返す。ほかのメソッドは、本文を失うので戻さない。HTML のスクリプトは、親の中継のページの `/__relay/<port>` を読み、`/__uk/<port>/<path>` へ `location.replace` する。親が中継のページでないときは、何もしない。
- Service Worker は、`destination` が `iframe` でない遷移を 403 にする。タブで開く遷移のほか、ゲストの `<object>`、`<embed>`、`<frame>` の文書も表示しない。
  - 応答には `frame-ancestors 'self'` とツールの origin、記事の origin を足す。Worker は、この値を `/__uk/sw.js` の先頭で渡す。
- 中継のページが受けるメッセージは、確認済みのツールのページの `window.parent` からのものと、中継のページの中のプレビューの iframe の `contentWindow` からのものだけにする。ツールのページが受けるメッセージは、開いた中継のページの `contentWindow` からのものだけにする。
- プレビューの origin に置くのは、Service Worker と中継のページだけで、シークレットは置かない。
- `isPreviewUrl` が https と別の origin を確認する条件は、変えない。
- 自己署名の証明書の https の別 origin と Chrome の試作では、COEP、複数のポート、絶対パスのサブリソース（`clientId` からポートを決める）、HMR の WebSocket、コンソールの 2 段の転送が動く。
- `apps/preview` の実装は、手元の http の 2 つの origin と Playwright の Chromium、Firefox、WebKit で、中継と遷移が動く。ツールのページは模擬のページで、https と実際の Safari では未確認である。

##### HTTP の要求と Cookie

ツールのページは、プレビューの要求を `vm.connect` の上の HTTP/1.1 で送る。
`vm.fetch` は、ブラウザの `Request` と `Response` が `Cookie` と `Set-Cookie` を落とすので使わない。
HTTP の解析は unkernel の `fetchOver` に任せる。`src/unkernel/http-client.ts` は、要求に `Cookie` の行を足し、応答の頭から `Set-Cookie` を取り出す。

- 1 つの要求に 1 つの接続を使い、`Connection: close` と `Accept-Encoding: identity` を送る。
- 要求のヘッダは、Fetch の仕様で禁止されたもの（`cookie`、`origin`、`referer`、`sec-` で始まるものなど）を渡さない。
- `gzip`、`x-gzip`、`deflate` で圧縮された応答は展開し、ほかの `Content-Encoding` は 502 にする。
- 応答の頭は 64 KiB、展開した後の本文は 64 MiB、全体は 30 秒を上限にする。
  - 上限の超過と、途中で切れた応答は 502 になる。30 秒を超えた要求には返事をせず、Service Worker が 504 を返す。
  - プレビューの origin へ返す失敗の文は固定で、応答のヘッダの値を含めない。
- 要求の `cookie` は捨て、保管した Cookie だけを付ける。応答の `Set-Cookie` は、保管してから全て除く。
- Cookie は `src/unkernel/cookie-jar.ts` がメモリに持つ。`Path`、`Expires`、`Max-Age` は RFC 6265 のとおりに扱う。
  - パスは、`/__uk/<port>` を除いたゲストのパスで比べる。
  - `Domain` は、`localhost`、`127.0.0.1`、プレビューのホスト名だけを受ける。
  - `Secure` の Cookie も送る。ゲストへの接続は、ページの中で閉じるためである。
  - 名前と値で 4,096 バイトを超えるものは捨て、50 件を超えたら作った順の古いものから捨てる。
  - 出典: [RFC 6265](https://www.rfc-editor.org/rfc/rfc6265#section-5)
- 状態が 301、302、303、307、308 で、`/` で始まり `//` で始まらない `Location` は、`..` を解決してから `/__uk/<port>` を前に足す。`/__uk/<port>/` で始まるものには足さない。

##### ポートと中継のページの選び方

Service Worker は、同じ origin の全てのタブで 1 つである。要求ごとに、ポートと中継のページを次のとおり選ぶ。

- ポートは、URL の `/__uk/<port>/`、要求したクライアント、`Referer` の順に決める。クライアントのポートは、覚えた経路があればそのポート、無ければクライアントの URL から読む。
- 中継のページは、自分の URL に `?r=<乱数>` を付ける。中継のページには `Referrer-Policy: same-origin` を返し、内側の iframe の最初の遷移の `Referer` にこの値が載るようにする。
- 一度選んだ中継のページは、要求したページの `clientId` ごとに、中継のページのクライアントの ID で覚える。
  - 覚えた中継のページが無くなったときは、別のページに渡さず 504 にする。
  - 遷移の要求に遷移元の `clientId` があるときは、遷移先も同じ中継のページにする。
- Service Worker は、覚えた `clientId` を `{ type: "relay:claim", clientIds }` で中継のページに知らせる。遷移では、遷移先の `resultingClientId` も知らせる。
  - 中継のページは、知らされた ID を新しいものから 1000 件まで覚え、`relay:who` の返事の `clientIds` に含める。
  - 要求を出したページの ID を知らせるのは、そのページの URL が、渡す先と同じポートの `/__uk/<port>/` を持つときだけである。`resultingClientId` には、この条件を付けない。
  - URL が `/__uk/` の外にあるページの ID は、どの中継のページも覚えていなければ結び付け直さない。知らされた ID が 1000 件を超えて忘れられたページが当たる。
  - `blob` の URL の Worker と `srcdoc` の iframe の ID も、結び付け直さない。これらのクライアントからの、URL にポートが無い要求は 404 になる。
- 覚えていない `clientId` の要求では、中継のページに `relay:who` で尋ねる。
  - URL が `/__uk/<port>/` を持つときは、そのポートの中継のページだけに尋ねる。1 つ以下なら尋ねずに進む。
  - URL からポートが分からないときは、ポートを決める前に、全ての中継のページに尋ねる。
  - その ID を持つと答えたページがあれば、そのページとポートを選び直して覚える。この選び方は、以下の `?r=` と URL の一致より先である。
  - 持つページが答えた時点で進む。どのページも持たないときは、全ての返事を最大 30 秒待ってから、以下の順で選ぶ。
- 同じポートの中継のページが 1 つのときは、尋ねずにそれを選ぶ。
- 同じポートの中継のページが複数あり、`Referer` に `?r=` があるときは、その識別子のページにだけ渡す。返事は 30 秒まで待ち、一致するページが無ければ 504 にする。
- `?r=` が無いときは、内側の iframe の URL（ハッシュを除く）が `Referer` と一致するページ、どれも一致しなければ最後のページを選ぶ。

次の場合は、別のタブに要求が渡ることがある。

- 同じポートを 2 つのタブで開いた状態で、プレビューの中のページが遷移か再読み込みをする。
  - 遷移元の `clientId` が遷移の要求に載るのは、確認した 3 つのブラウザのうち Chromium だけである。Firefox と WebKit は内側の iframe の URL で見分けるので、同じ URL を表示するタブではどちらか一方に決まる。
  - `history.pushState` の後の再読み込みでは、遷移元が戻るための HTML のページに替わり、そのページの ID はどの中継のページも持たない。Chromium でも遷移元を引き継げない。
  - Firefox は `history.pushState` の後の再読み込みの `Referer` に前の URL を残すので、別のタブが前の URL を表示していると、そのタブになる。
- ブラウザが Service Worker を停止した後に、`clientId` の無い遷移の要求が届く。覚えた ID で見分けられないので、停止していないときと同じく `?r=` と URL で選ぶ。
- プレビューの中の入れ子の iframe が要求する。

Service Worker の停止後に元の中継のページへ届くことは、手元の Chromium と Firefox で確認した。
WebKit で停止させた後の動きは未確認である。

ほかのサイトがプレビューの URL を iframe で開くと、`frame-ancestors` で表示は止まる。
要求がゲストに届くかは、ブラウザのストレージの分割に依存する。
ストレージを分割するブラウザでは、別のサイトの iframe から Service Worker に届かない。
同じサイトのページが開く iframe からの要求は、ゲストに届く。

差し替えた WebSocket の `bufferedAmount` は、`Blob` の変換を待つデータと、閉じ始めた後の `send` のバイト数である。

##### 中継のメッセージ

中継のページとツールのページの間のメッセージは、`apps/preview/src/protocol.ts` の型に合わせる。ツールのページは、送り元の中継のページの `contentWindow` でポートを見分ける。

| 向き          | メッセージ                                                           | 添える MessagePort で流すもの                                       |
| ------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| ツール → 中継 | `{ type: "preview:open", url }`                                      | なし                                                                |
| 中継 → ツール | `{ type: "preview:loaded" }`                                         | なし                                                                |
| 中継 → ツール | `{ type: "preview:request", method, path, headers, body, navigate }` | ツールが返す `{ status, statusText, headers, body }` か `{ error }` |
| 中継 → ツール | `{ type: "preview:ws-open", path, protocols }`                       | 下の WebSocket のメッセージ                                         |
| 中継 → ツール | `{ type: "fukuemon:console", ... }`                                  | なし                                                                |

- `path` は、`/__uk/<port>` を除いた、`/` で始まるゲストのパスとクエリである（例: `/src/main.tsx?t=123`）。
- `headers` は `[string, string][]`、`body` は `ArrayBuffer` か `null` である。`body` は Transferable として渡す。
- `navigate` は、遷移の要求のときに `true` にする。ツールのページは、`navigate` が `true` で、応答が UTF-8 か `charset` の指定が無い `text/html` のときだけ、コンソールの記録のスクリプトを入れる。`navigate` が `false` のとき（省略された場合を含む）は、応答を書き換えない。
  - 入れる位置は、`<head>` の直後、無ければ doctype の直後、どちらも無ければ先頭である。コメントの中の `<head>` と doctype は数えない。
- 本文はまとめて 1 回で送り、ストリーミングしない。Server-Sent Events のように終わらない応答は扱えない。
  - 本文と時間の上限は、[HTTP の要求と Cookie](#http-の要求と-cookie)にある。
- 中継のページが無いか、30 秒で応答が無いときは、Service Worker が 504 を返す。`{ error }` と形の違う返事には 502 を返す。
- WebSocket の MessagePort で流すメッセージは、次のとおり。
  - ツールが送る: `{ type: "open", protocol }`、`{ type: "message", data }`、`{ type: "close", code, reason }`
  - プレビューが送る: `{ type: "send", data }`、`{ type: "close", code, reason }`
- `data` は文字列か `ArrayBuffer` である。ツールの `close` に `code` が無いときは、異常終了（1006）にする。
- 差し替える WebSocket は、プレビューの origin と同じホストへの接続だけである。

#### Vite の起動と `vite build`

Vite のサーバーが応答するまでは、事前バンドルがあっても約 7.4〜7.9 秒（無制限）かかる。  
受け入れる値として扱い、起動中の段階（ディスクの取得、カーネルの起動、Vite の起動）を画面に出す。

- `npm run <script>` のスクリプトが単純な `vite ...` で、Vite の実行ファイルがあるときは、`node node_modules/vite/bin/vite.js` で直接起動する。シェルが解釈する文字、`pre` と `post` のスクリプトがあるときは、`npm` のまま起動する。
  - 直接起動では、`npm` が足す環境変数（`npm_package_version`、`npm_lifecycle_event` など）が渡らない。`vite.config` がこれらを読むプロジェクトでは、値が `undefined` になる。
- 事前バンドルは、Vite の起動から描画までを約 1.0〜1.6 秒縮め、応答までの約 7.4 秒の大半は残る。
- 残る時間の内訳は未確認である。短縮の候補は、ゲストの Node の CPU プロファイル（`--cpu-prof`）と `NODE_COMPILE_CACHE` による読み込みの確認で、採るかは実測で決める。
- `vite build` が 2 ディスクの構成で動くかは未確認である。ディレクトリの `rename(2)` は `redirect_dir=on` で通る。

#### RuntimeBackend の差分と移行

`RuntimeBackend` は、次の 6 つを変える。

| 項目              | 今                          | unkernel                                                                                                                   |
| ----------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `isSupported`     | `crossOriginIsolated`       | `checkSupport()` の結果を返す。JSPI が無いときの理由は `unsupported-engine` にする                                         |
| `ports.subscribe` | WebContainers が通知する    | ホストへの通知 API が無い。`/proc/net/tcp` を 250 ms ごとに読んで差分を通知する。検出は、HTTP の応答より約 0.7〜1.0 秒早い |
| `teardown`        | WebContainers の `teardown` | `vm.sync()`、`vm.stop()`、`exited` の順に待ち、ディスクのロックを放す                                                      |
| `ports` の `url`  | WebContainers が返す URL    | 中継のページの接頭辞 `https://<プレビューの origin>/__uk/<port>/`。[プレビューの origin](#プレビューの-origin)             |
| `previewMessages` | ポートの origin で見分ける  | 中継のページの `contentWindow` で見分ける。`attachPreview(port, contentWindow)` で登録した窓を使う                         |
| 同期              | 無い                        | 型に足さない。`src/unkernel/` が `files.writeFile` の後、`visibilitychange`、`pagehide`、`teardown` で `vm.sync()` を呼ぶ  |

- `files.list` は、BusyBox の `find` の `-exec echo` で、種別と名前を 1 行ずつ `vm.exec` から読む。
  - BusyBox の `find` に `-printf` が無いためである。
  - 改行を含む名前は扱わない。
- ポートの検出は `/proc/net/tcp6` も読む。`::` で待ち受けるポートは `tcp6` にだけ現れる。
- `startScript` のプロセスは標準出力だけを返し、標準エラーはページのコンソールに出す。
- ファイルの変更は、ゲストの Node で動かす `guest/watch-files.cjs` が知らせる。`node_modules` の下は、パッケージのディレクトリまでを見る。
- `@fukuemon/runtime-bridge` は、中継のスクリプトも `startScript` も変えない。
- `apps/playground` に、ライセンスのページへのリンクを足す。

移行の順序には、次の制約がある。

- `RuntimeBackend` の型の変更は、`src/webcontainer/` と `src/unkernel/` の両方が通る形で、先に入れる。
- `apps/playground` は unkernel で起動する。`bootNodeRuntime`（WebContainers）を呼ぶ画面は無い。
- `src/webcontainer/`、`@webcontainer/api`、[webcontainers-license](../../docs/adr/webcontainers-license.md) は、`apps/playground` が unkernel で起動する状態で E2E が通るまで消さない。

## Constraints

- `@webcontainer/api` を import するのは `src/webcontainer/` だけである。Oxlint の `no-restricted-imports` が止める。
- `src/guest/` から直下と `webcontainer/` の import も、Oxlint が止める。
- `guest/` のファイルは、実行環境が Node のプロセスを動かすことを前提にしている。Node のプロセスを持たない実行環境に差し替えるときは、`webcontainer/` に加えて `guest/` も直す。
- React と、workspace のどの package にも dependencies で依存しない。
- unkernel は、JSPI と cross-origin isolation を要する。JSPI が無いブラウザでは起動せず、案内を出す。
  - ADR: [Node と npm の実行環境を unkernel（v0.3 系）へ寄せて最適化する](adr/node-runtime-with-unkernel.md)
- 配信するイメージは書き換えず、更新は新しいパスに置く。同じパスで `ETag` と `Last-Modified` が変わると、Range で取り寄せた断片が、異なる版のものになるためである。
- 同じ origin のプレビューは、ポートが違っても互いの保存領域に届く。
- unkernel のプレビューは、Cookie の `SameSite` を判定しない。ほかのページが開いた iframe からの要求にも、保管した Cookie が付く。`SameSite` の動きを見せる教材には使えない。
- サーバーが設定した Cookie と `document.cookie` は、互いに見えない。
- `__Host-` と `__Secure-` の接頭辞の条件、`Partitioned`、有効期限の 400 日の上限は確認しない。
- WebSocket のハンドシェイクには、保管した Cookie が付かない。
- `fetch` の `credentials: "omit"` は見分けず、Cookie を付ける。
- `http://localhost:<port>/` の形の絶対 URL の `Location` は書き換えない。
  - ADR: [unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける](adr/preview-on-sibling-origin.md)

## Open Questions

未解決の論点

- プロセスの終わりが、最後の出力より先に届くかは確認していない。
- R2 と Worker が、強い `ETag`、`Last-Modified`、`Range`、CORS を実際のヘッダで満たすかは未確認。[イメージの配信](#イメージの配信)
- 実際の `pg` での終了時と同時接続、数 MB の行が `startScript` の標準入出力を通るかは未確認。[DB の橋渡し](#db-の橋渡し)
- プレビューの中継が、実際の証明書の別 origin、記事の埋め込み、製品版の Safari と Firefox で動くかは未確認。[プレビューの origin](#プレビューの-origin)
- 負荷の後にディスクの使用中が残る理由は未確認。[OPFS ディスクの識別と破棄](#opfs-ディスクの識別と破棄)
- `/work` を tmpfs にして `node_modules` の overlay を載せる構成で、Vite の事前バンドルが再利用され、HMR が動くかは未確認。[unkernel の実装](#unkernel-の実装)
- `vite build` の可否と、Vite の応答までの約 7.4 秒の内訳は未確認。[Vite の起動と `vite build`](#vite-の起動と-vite-build)
- headless でない Chrome、Safari、Firefox と、ワーカー内の JSPI が無い環境での挙動は未確認。
- 20 Mbps で Vite の応答が 11〜12 秒に延びる理由は未確認。
- 30 秒の起動の上限（`BootError` の `timeout`）に、ディスクの取得を含めるかは未決定。
