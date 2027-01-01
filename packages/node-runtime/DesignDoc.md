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
- 実行環境のイメージの配信。[実行環境のイメージの配信](../../apps/runtime-images/DesignDoc.md) で扱う。
- プレビューの中継ページと Service Worker。[プレビューの中継](../../apps/preview/DesignDoc.md) で扱う。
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

公開する型と引数の定義は [src/types.ts](src/types.ts) にある。

- store と関数が渡すデータはシリアライズできるプレーンな値だけにし、`unkernel` の型を含めない。
- `bootUnkernelRuntime` は、確定処理（`commit`）を除く起動が 30 秒以内に終わらないときは `BootError`（`timeout`）で失敗し、後から起動したインスタンスを破棄する。
  - 確定処理は起動の 30 秒に含めない。`bootUnkernelRuntime` は 30 秒の計測を止めた後に、確定処理が終わるまで最大 5 秒待つ。
- `database` が `true` のときは、訪問者のプロセスに DB 接続先の環境変数と、終了させない preload を渡す。PGlite と DB の状態は持たない。
- `startScript` は `@fukuemon/runtime-bridge` が中継スクリプトを起動するために使う。
- `ProcessHandle.hasListened()` と `ProcessHandle.listenedPorts()` の記録を出すのは `node:http` のサーバーだけである。
  - `net` などのサーバーでは、`hasListened()` が `false`、`listenedPorts()` が空のままになる。
- `files.readAll` が同時に読み込むのはツリー全体で 32 個までにする。
- ツリーの store は、`node_modules` 配下をパッケージのディレクトリまでにする。中身まで出すと項目が数千になるため。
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
  - プレビューの iframe は中継ページと同じ origin なので、宛先を自分の origin にして送る。中継ページは、送信元がプレビューの iframe の `contentWindow` であることを確認してから、確認済みのツールの origin を宛先にして転送する。メッセージの取り決めは [プレビューの中継のメッセージ](../../apps/preview/DesignDoc.md#メッセージ) にある。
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
  - `npm_config_registry=http://registry.npmjs.org/`: ゲストから HTTP で npm の registry へ接続するため。
  - `npm_config_fetch_retries=1`: npm の取得の再試行を 1 回にするため。
  - `npm_config_audit=false`、`npm_config_fund=false`: audit と fund を無効にするため。
    - これら npm の環境変数は、自動の `npm install` にも渡る。
    - `npm audit` を手動で実行すると「audit endpoint returned an error」で失敗する。
  - DB を使うときは、`PGHOST`、`PGUSER`、`PGDATABASE`、`DATABASE_URL`。

### unkernel の実装

`RuntimeBackend` の unkernel 実装は `src/unkernel/` にある。  
unkernel を import するのは `kernel.ts` と `index.ts` で、ほかは仮想マシンの操作を型 `Vm`（`vm.ts`）で受ける。  
教材の ID、イメージの URL、プレビューの origin は `createUnkernelBackend` の引数で受け取る。

実行時にゲストから届く先は `registry.npmjs.org` だけである。  
`net.backend` の `servers` は空にし、`routes` に `registry.npmjs.org` だけを置く。  
ゲストは HTTP でリクエストを送り、ブラウザの `fetch` が HTTPS で取得する。  
ほかのホストへの接続は `ECONNREFUSED` で失敗し、git や URL を指定した依存は取得できない。  
サンプルに入っているパッケージはイメージに入れて配る。  
訪問者は npm の registry にあるパッケージを、`package.json` への追記かターミナルの `npm install` で追加できる。  
registry が別のホストへ転送した場合はブラウザの `fetch` が追い、転送先が CORS を許可していればその中身がゲストに届く。  
転送を追わないようにする変更は入れない。  
registry が別のホストへ転送するかは確認していない。

- 起動の設定は、`unkernel-smp.wasm`、`cpus=4`、`memoryMiB=1536`、worker モード、HTTP ディスクの `cacheTurns: true` と `chunkSize: 4 MiB` にする。
- ディスクは、読み取り専用の OS `pruned.erofs`、教材ごとの読み取り専用の `nm-pb.erofs`、書き込みを受ける OPFS の永続ディスクの 3 つにする。
- `/work` は tmpfs にし、起動のたびに起動引数で受けたファイルを書き込む。訪問者のファイルのうち IndexedDB に保存しないもの（`.env` などのシークレット、ビルドの出力、上限を超えたファイル）を、永続ディスクに残さないため。
  - apps/playground の ADR: [save-visitor-files](../../apps/playground/adr/save-visitor-files.md)
- `nm-pb.erofs` は `/work/node_modules` に `redirect_dir=on` の overlay で載せる。upper と work は永続ディスクの `/data/nm-upper` と `/data/nm-work` に置く。ディスクを付けずに起動したときは、tmpfs の `/run/nm-upper` と `/run/nm-work` に置く。
- 起動のたびに、tmpfs、EROFS、overlay のマウントをホストから `vm.exec` で実行する。  
  マウントだけを `root` で実行し、最後に `/home/user`、`/work`、`/work/node_modules` の所有者を標準の `user`（uid 1000）にする。
  - イメージの `/home/user` は `root` の所有で、そのままだと npm がキャッシュを書き込めないため。
- `nm-pb.erofs` は、中のファイルの所有者を uid 1000 にして作成する。overlay の下の層のディレクトリとファイルはこの所有者のまま見えるため、root の所有にすると `npm install` が書き換えられない。
- 訪問者のプロセス、ファイル操作、実行環境が追加するファイルの書き込みは、`user` を指定せず、標準の `user` で実行する。
- 自動の `npm install` は `--ignore-scripts` を付けて実行する。
  - npm の registry にあるパッケージは実行時に取得できる。
  - `--ignore-scripts` は `apps/playground` が付ける。
- 入っている依存（`node_modules/.package-lock.json`）が作業ディレクトリのロックファイルと一致するときは、自動の `npm install` を省く。省く条件は `apps/playground` が決める。
  - apps/playground の ADR: [node-runtime-boot](../../apps/playground/adr/node-runtime-boot.md)
- ブラウザの対応は `checkSupport()` で確認し、JSPI が無いときは起動せずに案内を出す。

イメージとソースの控えの配信は [実行環境のイメージの配信](../../apps/runtime-images/DesignDoc.md) に、プレビューの中継ページ・Service Worker・`OpenPort` の URL・メッセージの取り決めは [プレビューの中継](../../apps/preview/DesignDoc.md) にある。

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
  else ロックを取れた
    T->>U: ④ 同じページでの再起動か、version が違うか記録が無いときは、新しい世代のディスクを開く。それ以外は、記録にあるディスクを開く
    U-->>T: 起動した
    T->>S: ⑤ 開いたディスクを記録する
    opt 古いディスクが残っている
      T->>U: ⑥ resetDataDisk で古いディスクを消す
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
- ディスクを付けないタブは、`node_modules` の overlay の upper と work を tmpfs に置く。
- 古いディスクは、新しいディスクの起動に成功してから消す。消せなくても起動は続け、次の起動で消し直す。
- 最初のファイル一覧の読み込みまでが 30 秒以内に完了した後、30 秒の計測を止め、通知の発行、ディスクの記録、古いディスクの削除を順に行う。
  - 記録の書き込みと古いディスクの削除には 5 秒の上限を置き、時間内に終わらないときは警告ログを出して起動を続ける。
  - 上限を超えた後に前の段階が終わっても、古いディスクの削除や 2 回目の記録へは進まない。古いディスクは、記録を書き終えた後にだけ消す。
- バージョンが変わったときは、`/data/nm-upper` だけを残さずディスクごと消す。lower を変えた overlay の upper は動作が保証されないため。
  - 出典: [Linux kernel: Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html)
- バージョンが変わったときに消えるのは、古い世代のディスクの内容（`node_modules` への書き込み、`.vite` の再生成物、npm のキャッシュ）だけ。
  - 作業ディレクトリのファイルは起動のたびに起動引数で受けたファイルを tmpfs に書き込むため、退避しない。
- 同じページでは同じ名前のディスクを開き直さず、世代で名前を変えて開く。`vm.stop()` と `exited` の後でも、負荷の後に前のカーネルがディスクの排他ハンドルを持ち続けると使用中になるため。
  - ハンドルを持ち続ける理由は未確認。
- 同じページの再起動でも、新しい世代のディスクに切り替えた後に古い世代のディスクを消すため、その内容は消える。
- 実行環境は `onNotice` でディスクの状態を通知するが、`apps/playground` は受け取らず、画面に出さない。
  - ディスクが永続でないときは、使用中や他タブがロックを保持していれば `not-persisted` を、それ以外の理由であれば `not-persisted-browser` を通知する。
  - version が変わったときは `packages-reset` を、永続ディスクでの起動が完了する前に記録にあるディスクを破棄したときは `packages-reset-after-failure` を通知する。
  - ページで永続ディスクでの起動が一度も完了しないうちに、記録と version が同じディスクを破棄して永続ディスクで起動できたときは通知を出す。  
    別のタブが使用中のためディスクなしで起動し、その後に起動し直したときも含む。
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

#### HTTP のリクエストと Cookie

ツールページは、プレビューのリクエストを `vm.connect` の上の HTTP/1.1 で送る。  
`vm.fetch` は、ブラウザの `Request` と `Response` が `Cookie` と `Set-Cookie` を落とすため使わない。  
HTTP の解析は unkernel の `fetchOver` に任せる。  
`src/unkernel/http-client.ts` はリクエストに `Cookie` 行を追加し、レスポンスのヘッダ部から `Set-Cookie` を取り出す。  
プレビューの中継の流れとメッセージは [プレビューの中継](../../apps/preview/DesignDoc.md) にある。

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
- unkernel のプレビューは Cookie の `SameSite` を判定しない。ほかのページが開いた iframe からのリクエストにも、保管した Cookie が付く。`SameSite` の動きを見せる教材には使えない。
- サーバーが設定した Cookie と `document.cookie` は互いに見えない。
- `__Host-` と `__Secure-` の接頭辞の条件、`Partitioned`、有効期限の 400 日の上限は確認しない。
- WebSocket のハンドシェイクには、保管した Cookie が付かない。
- `fetch` の `credentials: "omit"` は区別せず、Cookie を付ける。
- `http://localhost:<port>/` の形の絶対 URL の `Location` は書き換えない。
  - ADR: [preview-on-sibling-origin](adr/preview-on-sibling-origin.md)

## Open Questions

- プロセスの終了が最後の出力より先に届くかは確認していない。
- 負荷の後にディスクの使用中が残る理由は未確認。[OPFS ディスクの識別と破棄](#opfs-ディスクの識別と破棄)
- `/work` を tmpfs にして `node_modules` の overlay を載せる構成で、Vite の事前バンドルが再利用され、HMR が動作するかは未確認。[unkernel の実装](#unkernel-の実装)
- `vite build` の可否と、Vite の応答までの約 7.4 秒の内訳は未確認。[Vite の起動と `vite build`](#vite-の起動と-vite-build)
- headless でない Chrome、Safari、Firefox と、ワーカー内の JSPI が無い環境での挙動は未確認。
- 20 Mbps で Vite の応答が 11〜12 秒に延びる理由は未確認。
- 30 秒の起動上限（`BootError` の `timeout`）に、ディスクの取得を含めるかは未決定。
