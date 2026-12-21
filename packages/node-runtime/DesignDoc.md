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

- いつ起動し、いつ起動し直し、いつ保存するか。[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#起動から実行まで)の `src/code/` が持ち、保存は同じ文書の[保存](../../apps/playground/DesignDoc.md#保存)にある。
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
- `bootNodeRuntime` は、初期ファイルと、DB を使うか（`database`）を受け、起動の Promise を返す。30 秒で終わらないときは `BootError`（`timeout`）で失敗し、後から起動したインスタンスを破棄する。失敗は、理由（`crossOriginIsolated` が `false`、30 秒で終わらない、そのほか）を持つ。
- `database` が `true` のときは、訪問者のプロセスに DB の接続先の環境変数と、終了させない preload を渡す。PGlite と DB の状態は持たない。
- `startScript` は、スクリプトを作業ディレクトリの外に書き、`node` で起動する。`processes.list` に入れず、環境変数を渡さず、端末を付けない。`@fukuemon/runtime-bridge` が中継のスクリプトを起動するのに使う。
- `files.readAll` は、作業ディレクトリのファイルを、パス、種別、サイズ、テキストの中身で返す。`exclude` に当たるパスは読まず、`maxBytes` を超えるものとテキストとして読めないものは `text` を `null` にする。`limit` を超えた時点で `ReadLimitError` で失敗する。同時に読むのは、ツリーの全体で 32 個までにする。
- ツリーの store は、`node_modules` の下を、パッケージのディレクトリまでにする。中身まで出すと、項目が数千になるためである。

### RuntimeBackend

直下と `webcontainer/` の間は `RuntimeBackend`（`src/backend.ts`）で分ける。

| 処理              | `webcontainer/` が持つこと                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isSupported`     | `crossOriginIsolated` の判定                                                                                                                                             |
| `boot`            | WebContainers の起動、初期ファイルと `guest/` のファイルの書き込み、プレビューに入れるスクリプトの登録。登録できなくても、プレビューの記録が欠けるだけなので起動を続ける |
| `spawn`           | `NODE_OPTIONS` と環境変数の組み立て。`internal` のプロセスには渡さない                                                                                                   |
| `spawnShell`      | 起動するシェルのプログラムの決定                                                                                                                                         |
| `ports`           | 待ち受けたポートの通知、iframe の `sandbox` と `allow` の値、ポートの URL を書くファイルの更新                                                                           |
| `previewMessages` | プレビューからの `postMessage` の受信。待ち受けているポートの URL と同じ origin のメッセージだけを渡す                                                                   |
| `files`           | 一覧、バイト列での読み込み、書き込み、変更の通知。パスが無いときは `PathNotFoundError`（`message` の `ENOENT:` で見分ける）                                              |

- 直下は、store、記録の行を抜き出す処理、30 秒の判定、プレビューの URL の確認、`startScript` を持つ。
- 直下は、URL が `https:` で、ツールのページと別の origin のポートだけを `ports` の store に入れる。同じ origin のページを `allow-same-origin` の iframe で開くと、プレビューのスクリプトがツールのページを操作できるためである。

### 記録

- preload は、記録の行の先頭にプレフィックス（HTTP は `@@fd:http `、コンソールは `@@fd:console `）を付けて標準出力に書く。直下の `record-lines.ts` が、プロセスの出力からその行を抜き出して store に入れ、残りを端末に渡す。
- 行が途中で切れて届いたときは、改行がそろうまで端末に渡さない。チャンクの末尾がプレフィックスの先頭の数文字のときは 50 ms 待つ。プレフィックスから 4 MB を超えても改行が来ないときは、記録の行でないとみなす。
- コンソールの記録（`guest/console-trace.cjs`、`guest/preview-console.cjs`）は、`console.debug` から `console.error` までの 5 つを包み、引数を値の木に写す。
  - getter、`toJSON`、Proxy のトラップは実行しない。訪問者のコードを、記録のために実行しないためである。例外と上限の値は `guest/console-value.cjs` にある。
  - 書式指定子（`%s`、`%o`）は解釈せず、引数をそのまま記録する。プレビューの捕捉されなかった例外と、処理されなかった Promise の拒否は記録しない。
  - preload は、標準出力が端末のときだけ記録の行を書く。パイプやファイルに書くプログラムの出力に、記録の JSON を混ぜないためである。
  - プレビューのスクリプトは、ツールのページの origin を宛先にして `window.parent` へ送る。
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

`RuntimeBackend` の unkernel 版（`src/unkernel/`）は未実装である。  
次の設計で作る。

- 起動の設定は、`unkernel-smp.wasm`、`cpus=4`、`memoryMiB=1536`、worker モード、`cacheTurns: true` にする。
- ディスクは、読み取り専用の OS `pruned.erofs` と、教材ごとの読み取り専用の `nm-pb.erofs`、書き込みを受ける OPFS の永続ディスクの 3 つにする。
- `/work` は tmpfs にし、起動のたびに IndexedDB のファイルを書く。訪問者のファイルのうち IndexedDB に保存しないもの（`.env` などのシークレット、ビルドの出力、上限を超えたファイル）を、永続ディスクに残さないためである。
  - ADR: [訪問者のファイルを埋め込みの ID ごとに IndexedDB に保存し、シークレットのファイル、ビルドの出力、.git、リンクを除き、上限を付ける](../../apps/playground/adr/save-visitor-files.md)
- `nm-pb.erofs` は、`/work/node_modules` に `redirect_dir=on` の overlay で載せる。upper と work は永続ディスクの `/data/nm-upper` と `/data/nm-work` に置く。
- 起動のたびに、tmpfs、EROFS、overlay のマウントをホストから `vm.exec` で流す。
- `npm install` は `--ignore-scripts` を付けて流し、registry の応答は Edge でキャッシュする。
- イメージに含めた `package-lock.json` と作業ディレクトリのものが同じときは、自動の `npm install` を省ける。省く条件は `apps/playground` が決める。
  - ADR: [Node の実行環境をページを開いたときに起動し、npm install はいつも、起動のコマンドは保存したファイルが無いときだけ自動で実行する](../../apps/playground/adr/node-runtime-boot.md)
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
- 起動の起点は `node/<material-id>.json` だけにする。ファイルのパスは、この JSON から決める。
- Worker は、R2 の `get` に `Range` と条件のヘッダを渡し、`httpEtag` を `ETag`、`uploaded` を `Last-Modified` として返す。`Range` には 206 と `Content-Range` で答える。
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
  T->>T: ② node/<material-id>.json から version（os-id と nm-id）を決める
  T->>L: ③ material-id のロックを ifAvailable で取る
  alt ロックを取れない（別のタブが使っている）
    T->>U: ディスクを付けずに起動する
    T-->>T: node_modules への書き込みが保存されない旨を画面に出す
  else ロックを取れた
    T->>U: ④ version が同じなら記録のディスクを、違うか記録が無いなら新しい世代のディスクを開く
    U-->>T: 起動した
    T->>S: ⑤ 開いたディスクを記録する
    opt 古いディスクが残っている
      T->>U: ⑥ resetDataDisk で古いディスクを消す
      T-->>T: 版が変わったので追加のパッケージを入れ直す旨を 1 回出す
    end
  end
```

※ 丸数字は、ロックを取れたときに通る順を表す。

- ディスクの `name` は `node-<material-id>~<世代>`、`version` は `<os-id>.<nm-id>` にする。世代は 1 から始め、同じページでの再起動と版の変更で 1 つ進める。
- ロックは、ツールのページが起動から終了まで持つ。別のタブが持っているときは、ディスクを付けずに起動する。OPFS のディスクには、スナップショットのモードが無いためである。
- 古いディスクは、新しいディスクの起動に成功してから消す。消せなくても起動は続け、次の起動で消し直す。
- 版が変わったときは、`/data/nm-upper` だけを残さず、ディスクごと消す。lower を変えた overlay の upper は、動作が保証されないためである。
  - 出典: [Linux kernel: Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html)
- 版が変わったときに破棄するのは、追加で入れたパッケージ、`.vite` の再生成物、npm のキャッシュだけである。作業ディレクトリのファイルは、tmpfs に起動のたびに IndexedDB から書くので、退避しない。追加で入れたパッケージは、`package.json` から `npm install` で入れ直す。
- 同じページでは、同じ名前のディスクを開き直さない。`vm.sync()`、`vm.stop()`、`exited` の後でも、負荷の後に前のカーネルがディスクの排他ハンドルを持ち続けると、`DiskInUseError` になるためである。
  - 同じページで名前を変えて開き直すと、`DiskInUseError` は出なかった。
  - ハンドルを持ち続ける理由は未確認である。
- ページを離れる前に、`vm.sync()`（13〜14 ms）を呼ぶ。編集の最後から 2 秒後、`visibilitychange` で隠れたとき、`pagehide` のときに呼ぶ。呼ばないと、直前の書き込みが失われ、中身が欠けたファイルを読むことがある。

#### DB の橋渡し

ゲストの中の中継のスクリプトは、今のまま Node で `/tmp/.s.PGSQL.5432` を待ち受け、`startScript` の標準入出力でページとつなぐ。  
`@fukuemon/runtime-bridge` は変えない。

- `pg` は、終了時に `Terminate` を送ってから接続を閉じる。応答を待つ要求が無い状態で閉じるので、半クローズで応答が失われる恐れは小さい。実際の `pg` での終了時と同時接続の確認は未実施で、実装の前に確認する。
- 同時の接続は、中継のスクリプトが接続の ID で分けている。
- vsock（`kwbox vsock connect` と `vm.vsock.listen`）とホストコマンドは、接続ごとにプロセスを 1 つ起動し、中継の Node も要る。標準入出力で足りないと分かったときの代案にする。
  - 往復は約 1 ms、転送は 46〜75 MB/s だった。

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
  R->>F: ③ プレビューの URL を iframe の src にする
  F->>W: ④ ページと資源を要求する
  W->>R: ⑤ 要求を MessageChannel で渡す
  R->>T: ⑥ postMessage で要求を渡す
  T->>G: ⑦ vm.fetch で要求する
  G-->>T: 応答
  T-->>R: 応答
  R-->>W: 応答
  W-->>F: COEP と CORP を足し、WebSocket の差し替えスクリプトを入れた応答
  opt HMR の WebSocket
    F->>R: 差し替えた WebSocket が postMessage で送る
    R->>T: postMessage で渡す
    T->>G: vm.connect でポートにつなぐ
  end
```

※ 丸数字は、毎回通る順を表す。

- Service Worker は、ゲストの応答に `Cross-Origin-Embedder-Policy: require-corp` と `Cross-Origin-Resource-Policy: cross-origin` を足す。ツールのページが cross-origin isolated なので、iframe の文書にも COEP が要る。
- Service Worker は、HTML の応答に、WebSocket を `postMessage` に差し替えるスクリプトを足す。
- ツールのページへ渡す `OpenPort` の `url` は、中継のページの URL にする。ポートと、ツールのページの origin は、その URL のクエリで渡す。
- ポートは origin では見分けられないので、中継のページごとの `contentWindow` で見分ける。`previewMessages` は、メッセージの送り元の `contentWindow` から `port` を決める。
- 中継のページが受けるメッセージは、ツールのページの origin のものだけにする。ツールのページが受けるメッセージは、開いた中継のページの `contentWindow` からのものだけにする。
- プレビューの origin に置くのは、Service Worker と中継のページだけで、シークレットは置かない。
- `isPreviewUrl` が https と別の origin を確認する条件は、変えない。
- 実際の PoC は、1 つのポート、`http://127.0.0.1` の別 origin、HTTP、HMR の WebSocket、DOM の通知で確認した。複数のポートの振り分け、https、サブリソースの絶対パス（`/@vite/client` など）と、プレビューの中のページの遷移は未確認である。

#### Vite の起動と `vite build`

Vite のサーバーが応答するまでは、事前バンドルがあっても約 7.4〜7.9 秒（無制限）かかる。  
受け入れる値として扱い、起動中の段階（ディスクの取得、カーネルの起動、Vite の起動）を画面に出す。

- 事前バンドルが省くのは、依存の走査と最適化の約 1.0〜1.6 秒で、応答までの約 7.4 秒の大半は残る。
- 残る時間の内訳は未確認である。短縮の候補は、ゲストの Node の CPU プロファイル（`--cpu-prof`）と `NODE_COMPILE_CACHE` による読み込みの確認で、採るかは実測で決める。
- `vite build` が 2 ディスクの構成で動くかは未確認である。ディレクトリの `rename(2)` は `redirect_dir=on` で通る。

#### RuntimeBackend の差分と移行

`RuntimeBackend` は、次の 3 つを変える。

| 項目              | 今                           | unkernel                                                                                                                    |
| ----------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `isSupported`     | 同期で `crossOriginIsolated` | `checkSupport()` が非同期なので、`Promise` を返す。JSPI が無いときの理由 `unsupported-engine` を `BootFailureReason` に足す |
| `ports.subscribe` | WebContainers が通知する     | ホストへの通知 API が無い。`/proc/net/tcp` を 250 ms ごとに読んで差分を通知する。検出は、HTTP の応答より約 0.7〜1.0 秒早い  |
| `teardown`        | WebContainers の `teardown`  | `vm.sync()`、`vm.stop()`、`exited` の順に待ち、ディスクのロックを放す                                                       |

- `files.list` は、BusyBox の `find` の `-exec echo` で、種別と名前を 1 行ずつ `vm.exec` から読む。
  - BusyBox の `find` に `-printf` が無いためである。
  - 改行を含む名前は扱わない。
- `@fukuemon/runtime-bridge` は、中継のスクリプトも `startScript` も変えない。
- `apps/playground` は、`BootFailureReason` の新しい理由の文言と、ライセンスのページへのリンクを足す。

移行の順序には、次の制約がある。

- `RuntimeBackend` の型の変更は、`src/webcontainer/` と `src/unkernel/` の両方が通る形で、先に入れる。
- `src/unkernel/` は、イメージの配信とプレビューの origin が動いてから、デフォルトにする。
- `src/webcontainer/`、`@webcontainer/api`、[webcontainers-license](../../docs/adr/webcontainers-license.md) は、unkernel がデフォルトになり、E2E が通るまで消さない。

## Constraints

- `@webcontainer/api` を import するのは `src/webcontainer/` だけである。Oxlint の `no-restricted-imports` が止める。
- `src/guest/` から直下と `webcontainer/` の import も、Oxlint が止める。
- `guest/` のファイルは、実行環境が Node のプロセスを動かすことを前提にしている。Node のプロセスを持たない実行環境に差し替えるときは、`webcontainer/` に加えて `guest/` も直す。
- React と、workspace のどの package にも dependencies で依存しない。
- unkernel は、JSPI と cross-origin isolation を要する。JSPI が無いブラウザでは起動せず、案内を出す。
  - ADR: [Node と npm の実行環境を unkernel（v0.3 系）へ寄せて最適化する](adr/node-runtime-with-unkernel.md)
- 配信するイメージは書き換えず、更新は新しいパスに置く。同じパスで `ETag` と `Last-Modified` が変わると、Range で取り寄せた断片が、異なる版のものになるためである。
- 同じ origin のプレビューは、ポートが違っても互いの保存領域に届く。
  - ADR: [unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける](adr/preview-on-sibling-origin.md)

## Open Questions

未解決の論点

- プロセスの終わりが、最後の出力より先に届くかは確認していない。
- R2 と Worker が、強い `ETag`、`Last-Modified`、`Range`、CORS を実際のヘッダで満たすかは未確認。[イメージの配信](#イメージの配信)
- 実際の `pg` での終了時と同時接続、数 MB の行が `startScript` の標準入出力を通るかは未確認。[DB の橋渡し](#db-の橋渡し)
- https の別 origin で、COEP、Service Worker の登録、WebSocket の中継が動くかは未確認。[プレビューの origin](#プレビューの-origin)
- 負荷の後に `DiskInUseError` が残る理由は未確認。[OPFS ディスクの識別と破棄](#opfs-ディスクの識別と破棄)
- `/work` を tmpfs にして `node_modules` の overlay を載せる構成で、Vite の事前バンドルが再利用され、HMR が動くかは未確認。[unkernel の実装](#unkernel-の実装)
- `vite build` の可否と、Vite の応答までの約 7.4 秒の内訳は未確認。[Vite の起動と `vite build`](#vite-の起動と-vite-build)
- headless でない Chrome、Safari、Firefox と、ワーカー内の JSPI が無い環境での挙動は未確認。

未実装

- `src/unkernel/`、イメージを作るスクリプト、R2 の配信、プレビューの origin。[unkernel の実装](#unkernel-の実装)
