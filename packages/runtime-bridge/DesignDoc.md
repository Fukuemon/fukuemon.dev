---
type: feature-design
title: 実行環境のつなぎ
description: 実行環境を登録する口と、訪問者の Node のコードの DB の接続を、実行環境の中の中継のプロセスを通してページの PGlite につなぐ処理の目的、範囲、構成、制約
status: draft
governs:
  - packages/runtime-bridge/
verified_commit: unverified
---

# 実行環境のつなぎ

## Purpose

`@fukuemon/runtime-bridge` は、実行環境の間をつなぐ。  
今つなぐのは、訪問者の Node のコード（`pg`）と、ページの Web Worker の PGlite である。  
実行環境ごとの package は互いに依存せず、つなぎだけがこの package に集まる。

- ルートの ADR-0018: [実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する](../../docs/adr/0018-runtime-packages-and-bridge.md)

- ルートの ADR-0020: [ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する](../../docs/adr/0020-shared-pglite.md)

## Scope

持つもの。

- 実行環境を登録する口（`createRuntimeBridge`）
- 実行環境の中の Node が動かす DB の中継のスクリプト（`src/relay/`）と、中継の行の形式
- 中継のスクリプトを文字列に束ねる Vite の plugin（`runtimeScripts`）

持たないもの。

- PGlite の実行とキュー。[@fukuemon/sql-runtime](../sql-runtime/DesignDoc.md) が持つ。
- プロセスの起動と、実行環境の中のファイル。[@fukuemon/node-runtime](../node-runtime/DesignDoc.md) が持つ。

## Structure and Flow

`createRuntimeBridge` は、`register(kind, runtime)`、`ready()`、`dispose()` を持つ。

- `node`（`NodeRuntime`）と `sql`（`WireProtocolDatabase`）の両方が登録されたときに、つなぎを張る。`node` を登録し直すと、前のつなぎを外してから張り直す。
- つなぎは、`NodeRuntime` の `startScript` で中継のスクリプトを起動する。中継のプロセスは `/tmp/.s.PGSQL.5432` で待ち受ける。
- `ready()` は、中継が待ち受けるまで待つ。中継が待ち受ける前に終了したときは、ログに出し、待つのをやめる。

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

中継の行は、`@@fd:pg ` を付けた 1 行の JSON である。形式は `src/relay/protocol.ts` にある。

- 中継のプロセスの出力は、`ready`、接続の ID と base64 のメッセージ、接続を閉じたことの 3 種類である。ページは、中継のプロセスの標準入力に、接続の ID と応答か、接続を閉じることを書く。
- プレフィックスの無い行（中継のログと、標準入力のエコー）と、形に合わない行は捨てる。応答の行は数 MB になるので、届いたチャンクだけで改行を探す。
- 中継のプロセスは、接続ごとに ID を振り、途中まで届いたデータを 1 つのメッセージに組み直してから行にする。`SSLRequest` には `N` を返し、`CancelRequest` はページに渡さない。長さが正しくないメッセージを送った接続は閉じる。
- `exchange` が `error` を返したときは、その接続に `ErrorResponse` を書いてから、接続を閉じる行を書く。

## Constraints

- `src/relay/` の中継のスクリプトは、`src/relay/` の外を import しない。実行環境の中の Node で動くためである。
- package の直下は、中継のスクリプトを文字列（`?bundle`）として import し、`relay/protocol.ts` をモジュールとして import する。`relay/protocol.ts` はブラウザと Node の両方で読むので、どちらに固有の API も使わない。
- `?bundle` を束ねる plugin は、`vite.ts` に置き、`@fukuemon/runtime-bridge/vite` で export する。`apps/playground` の `vite.config` と `vitest.config` は、plugin を登録するだけである。束ねた結果はコミットしない。
- `src/relay/` と `vite.ts` の型は、Node の型を読む `tsconfig.node.json` で確認する。
- 中継のプロセスは、終了しても起動し直さない。終了したときは知っている接続を全て閉じ、`pg` は実行環境を起動し直すまで DB に接続できない。
- 中継のスクリプトは、実行環境が Node のプロセスを動かすことを前提にする。Node のプロセスを持たない実行環境に差し替えるときは、このスクリプトも直す。
- `@fukuemon/sql-runtime` からは型だけを import する。`@fukuemon/node-runtime` からは、型と、ソケットのパスの定数（`DATABASE_SOCKET_PATH`）を import する。
- React、`@fukuemon/ui`、`@fukuemon/playground-project` に依存しない。

## Open Questions

- なし
