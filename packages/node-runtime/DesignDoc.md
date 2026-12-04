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

- packages/node-runtime の ADR-0001: [Node と npm の実行に WebContainers を使い、API を呼ぶコードを 1 つのモジュールに閉じる](adr/0001-webcontainers.md)

- packages/node-runtime の ADR-0002: [実行環境が足すファイルを訪問者の作業ディレクトリの外に置き、preload を NODE_OPTIONS で渡す](adr/0002-runtime-files-outside-workdir.md)

- ルートの ADR-0021: [HTTP の流れとコンソールを、実行環境の中の preload とプレビューのスクリプトで記録し、記録の行を端末に出さない](../../docs/adr/0021-record-http-and-console.md)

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

- preload は、記録の行の頭にプレフィックス（HTTP は `@@fd:http `、コンソールは `@@fd:console `）を付けて標準出力に書く。直下の `record-lines.ts` が、プロセスの出力からその行を抜き出して store に入れ、残りを端末に渡す。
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

## Constraints

- `@webcontainer/api` を import するのは `src/webcontainer/` だけである。Oxlint の `no-restricted-imports` が止める。
- `src/guest/` から直下と `webcontainer/` の import も、Oxlint が止める。
- `guest/` のファイルは、実行環境が Node のプロセスを動かすことを前提にしている。Node のプロセスを持たない実行環境に差し替えるときは、`webcontainer/` に加えて `guest/` も直す。
- React と、workspace のどの package にも dependencies で依存しない。

## Open Questions

- プロセスの終わりが、最後の出力より先に届くかは確認していない。
