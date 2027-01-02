---
type: feature-design
title: 実行環境のブリッジ
description: 実行環境を登録するインターフェースと、訪問者の Node コードからの DB 接続を、実行環境内の中継プロセスを通してページの PGlite に接続する処理の目的、範囲、構成、制約
status: draft
governs:
  - packages/runtime-bridge/
verified_commit: unverified
---

# 実行環境のブリッジ

## Purpose

`@fukuemon/runtime-bridge` は実行環境の間を接続する。  
現在接続するのは、訪問者の Node コード（`pg`）とページの Web Worker の PGlite の間。  
実行環境ごとの package は互いに依存せず、相互接続の処理だけをこの package に集める。

- ルートの ADR: [runtime-packages-and-bridge](../../docs/adr/runtime-packages-and-bridge.md)
- ルートの ADR: [shared-pglite](../../docs/adr/shared-pglite.md)

## Scope

対象。

- 実行環境を登録するインターフェース（`createRuntimeBridge`）
- 実行環境内の Node が動かす DB 中継スクリプト（`src/relay/`）と中継行の形式
- 中継スクリプトを文字列にバンドルする Vite プラグイン（`runtimeScripts`）

対象外。

- PGlite の実行とキュー。[@fukuemon/sql-runtime](../sql-runtime/DesignDoc.md) で扱う。
- プロセスの起動と実行環境内のファイル。[@fukuemon/node-runtime](../node-runtime/DesignDoc.md) で扱う。

## Structure and Flow

`createRuntimeBridge` は `register(kind, runtime)`、`ready()`、`dispose()` を持つ。

- `node`（`NodeRuntime`）と `sql`（`WireProtocolDatabase` と稼働状態の `status`）の両方が登録されたときに中継を接続する。  
  `node` を登録し直すと、前の接続を解除してから接続し直す。
- 接続時は `NodeRuntime` の `startScript` で中継スクリプトを起動する。中継プロセスは `/tmp/.s.PGSQL.5432` で待ち受ける。
- `ready()` は中継プロセスが待ち受けるまで待機する。待ち受ける前に終了したときはログに出力し、待機をやめる。

次の図は、訪問者の Node コードから PGlite までの中継の流れを示す。

```mermaid
sequenceDiagram
  participant N as 訪問者の Node のコード（pg）
  participant R as DB の中継のプロセス
  participant B as runtime-bridge
  participant D as Web Worker の PGlite

  B->>R: startScript で起動する
  R-->>B: ready の行
  N->>R: Unix ドメインソケットに接続し、メッセージを送る
  R->>B: 接続の ID とメッセージを 1 行で出す
  B->>D: exchange（接続の ID、メッセージ）
  D-->>B: 応答のバイト列
  B->>R: 接続の ID と応答を 1 行で書く
  R-->>N: 応答を書く
  N->>R: 接続を閉じる
  R->>B: close の行
  B->>D: close（接続の ID）
```

中継行は `@@fd:pg ` を先頭に付けた 1 行の JSON で、形式は `src/relay/protocol.ts` にある。

- 中継プロセスの出力は、`ready`、接続 ID と base64 のメッセージ、接続を閉じたことの 3 種類。ページは中継プロセスの標準入力に、接続 ID と応答、または接続を閉じることを書き込む。
- プレフィックスの無い行（中継ログと標準入力のエコー）と、形式に合わない行は破棄する。応答行は数 MB になるため、届いたチャンクの中だけで改行を探す。
- 中継プロセスは接続ごとに ID を割り当て、途中まで届いたデータを 1 つのメッセージに組み立ててから行にする。`SSLRequest` には `N` を返し、`CancelRequest` はページに渡さない。長さが正しくないメッセージを送った接続は閉じる。
- `exchange` が `error` を返したときは、その接続に `ErrorResponse` を書き込んでから、接続を閉じる行を書き込む。
- DB を別のタブが使っているときと切り替えたときは、接続に `ErrorResponse` で `IN_USE`（DB は別のタブで使っており「このタブで使う」を押す案内）を返して閉じる。
- DB を別のタブに渡したときは、最後の `ReadyForQuery` の状態が `T` か `E` の接続を、`ErrorResponse` を返して閉じる。  
  待機中の接続は閉じない。  
  応答を待つ接続は、応答を返した後に状態を見て閉じる。
- DB の Web Worker が止まったときは、上に加えて、`Sync` の前の拡張クエリ（`begin` を書かないカーソル）の途中の接続も閉じる。
- 閉じた接続から後で届いたメッセージは、DB に渡さない。

## Constraints

- `src/relay/` の中継スクリプトは実行環境内の Node で動作するため、`src/relay/` の外を import しない。
- package の直下は、中継スクリプトを文字列（`?bundle`）として import し、`relay/protocol.ts` をモジュールとして import する。`relay/protocol.ts` はブラウザと Node の両方で読み込むため、どちらかに固有の API は使わない。
- `?bundle` をバンドルするプラグインは `vite.ts` に置き、`@fukuemon/runtime-bridge/vite` で export する。`apps/playground` の `vite.config` と `vitest.config` はプラグインを登録するだけ。バンドル結果はコミットしない。
- `src/relay/` と `vite.ts` の型は、Node の型を読む `tsconfig.node.json` で確認する。
- 中継プロセスは終了しても再起動しない。終了したときは把握している接続を全て閉じ、`pg` は実行環境を再起動するまで DB に接続できない。
- 中継スクリプトは、実行環境が Node プロセスを動かすことを前提にする。Node プロセスを持たない実行環境に差し替えるときは、このスクリプトも修正する。
- `@fukuemon/sql-runtime` からは型だけを import する。  
  `@fukuemon/sql-runtime/worker` からは `lastTransactionStatus`、`IN_USE`、`STOPPED` を値として import する。  
  トランザクションの状態の読み取りとエラーの文を `@fukuemon/sql-runtime` と共有し、途中の接続を閉じる判定がずれるのを防ぐため。  
  `src/relay/` の中継スクリプトは import しない。  
  `@fukuemon/node-runtime` からは型とソケットパスの定数（`DATABASE_SOCKET_PATH`）を import する。
- 閉じる接続の `pg` の `Client` か `Pool` に `error` のリスナーが無いと、Node のプロセスは終了する。
- `begin` を書かずにカーソルで `INSERT` している途中に切り替えると、前半は消えずに確定し、接続は閉じない。  
  DB を渡す前の `release` が `Sync` を送るため。
- 拡張クエリで `BEGIN` と `INSERT` を送り、`Sync` でなく `Flush` で応答を受けて止まっている接続は、切り替えで閉じない。  
  前半は取り消され、取り返した後の続きは外の文として確定しうる。  
  ワイヤプロトコルを自分で組むか、`Sync` を遅らせるクライアントに限る（実行では未確認）。
- React、`@fukuemon/ui`、`@fukuemon/playground-project` に依存しない。
