---
type: feature-design
title: SQL の実行環境
description: PGlite で SQL を実行して結果の形にする処理と、PGlite を Web Worker で動かし、ページで共有して保存する実装の目的、範囲、構成、制約
status: draft
governs:
  - packages/sql-runtime/
verified_commit: unverified
---

# SQL の実行環境

## Purpose

`@fukuemon/sql-runtime` は、訪問者の SQL をブラウザ内の PGlite で実行する。  
SQL パネルと訪問者の Node コードは、ページに 1 つの PGlite を共有する。  
ツールページのメインスレッドでは SQL を実行せず、PGlite を Web Worker で動かす。

- packages/sql-runtime の ADR: [pglite](adr/pglite.md)
- ルートの ADR: [shared-pglite](../../docs/adr/shared-pglite.md)

## Scope

対象。

- `SqlDatabase`、`WireProtocolDatabase`、`Store` と、結果とエラーの型
- PGlite で SQL を実行し、`SqlResponse` に変換する関数（`runSql`）
- `SqlDatabase` からテーブル、カラム、型、主キー、外部キー、NOT NULL を読み取る関数（`readSchema`）
- PGlite を Web Worker で動かす実装（`createBrowserDatabase`）と要求キュー
- DB の中身の IndexedDB への保存と、初期状態に戻す処理

対象外。

- 結果の表示。`apps/playground` の `sql/` で扱う。
- Node コードの接続を中継する処理。[@fukuemon/runtime-bridge](../runtime-bridge/DesignDoc.md) で扱う。
- PGlite を読み込むタイミング。[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#保存) にある。

## Structure and Flow

### エントリーポイントと公開インターフェース

エントリーポイントは次のとおり。

| エントリーポイント              | 内容                                                                                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fukuemon/sql-runtime`         | 型と、`runSql` および `readSchema`。PGlite からは型だけを import し、DOM と Worker の API を使わない                                                                                                                      |
| `@fukuemon/sql-runtime/worker`  | PGlite を Web Worker で動かす `SqlDatabase` と `WireProtocolDatabase` の実装、接続に返すエラーの文（`IN_USE`、`STOPPED`）。Web Worker のスクリプトは `src/worker/worker.ts`                                               |
| `@fukuemon/sql-runtime/testing` | 同じプロセスで handler と PGlite を動かすテスト用 DB（`createInProcessDatabase`）とタブ間の模擬（`createInProcessTabs`）。停止、読み込みと削除の失敗、応答の保留、別のタブからの引き継ぎ要求（`takeElsewhere`）を起こせる |

型は `src/index.ts` に置く。  
`Store` はほかの実行環境 package やキャンバスと同じ形（`subscribe` と `getSnapshot`）を使う。

- `run` は SQL を受け取り、文ごとの結果（`results`）か `error` を返す。SQL の失敗時や DB の停止時でも、Promise を失敗させない。
- `exchange` は Node コードの接続 ID と Postgres のワイヤプロトコルメッセージを受け取り、応答のバイト列を返す。
- `probe` は判定用の SQL を受け取り、判定ごとに乱数名の拡張クエリを送り、Sync の後に文を閉じる。最初の行を返し、失敗したときと行が無いときは `undefined` を返す。利用者の準備済み文と、接続の無名の準備済み文は消さない。
- Web Worker で動かす実装は、ほかに読み込み段階の store（`idle`、`loading`、`seeding`、`ready`、`failed`）、読み込みを開始する `load`、初期状態に戻す `clear` を持つ。  
  ロックを扱う `claim`、`claimed`、`onClaim`、`takeOver` も持つ。  
  `takeOver` はほかのタブに DB を渡すように頼み、取れたら `true`、取れないときは `false` を返す。  
  保存する DB では、`load`、`run`、`exchange`、`probe`、`clear` が、先に DB のロックを取る。  
  Web Worker は最初に `load`、`run`、`exchange`、`probe` のいずれかを呼んだときに生成する。

### runSql の結果生成

`runSql` は次のとおり結果を生成する。

- 複数の文を渡したときは文ごとの結果を返す。Web Worker で動かす実装は、最後の文以外の結果の `rows` を空にしてから送る。
- 1 つの文が失敗したときは、`ROLLBACK` を実行して全部を取り消す。SQL の中の `BEGIN` が失敗したまま残ると、次の SQL が全て失敗するため。`ROLLBACK` も失敗したときは元のエラーを返す。
- 1 つの結果は先頭の 100,000 行までとし、`totalRows` と `truncated` で打ち切ったことを示す。
  - apps/playground の ADR: [sql-result-rows](../../apps/playground/adr/sql-result-rows.md)
- `json` と `jsonb` のセルは `JSON.parse` せず、Postgres が返す文字列のまま保持する（`withLosslessJson`）。`JSON.parse` は安全な整数の範囲を超える値の桁を落とすため。

### readSchema のスキーマ取得

`readSchema` は次のとおりスキーマを読み取る。

- `run` に 1 つの文を渡して読み取る。Web Worker で動かす実装は最後の文の行だけを送るため。
- search_path で見えるテーブルを名前順に、カラムを定義順に返す。カラムの無いテーブルも返す。
- 外部キーは、制約ごとに参照元のカラムと、参照先のテーブルおよびカラムを返す。複合キーは制約のカラム順に対応させる。
- テーブルと外部キーの参照先テーブルには OID を付ける。別のスキーマにある同じ名前のテーブルを名前では見分けられないため。
- 読み取れないときも Promise を失敗させず、`error` を返す。

### Web Worker のキュー制御

Web Worker は `run`、`exchange`、`probe` を 1 つのキューに並べ、PGlite に 1 つずつ渡す。

- 応答の最後の `ReadyForQuery` がトランザクション中を示す間は、その接続の要求だけを通す。
- ほかの接続のトランザクション中に来た `run` は、30 秒待っても始まらないときに `error` を返す。`exchange` と `probe` は上限なしで、開いたトランザクションが閉じるまで待つ。
- `Terminate` は PGlite に渡さない。PGlite は `Terminate` に `ReadyForQuery` を返さず、その接続がキューを占有し続けるため。
- 接続が閉じたときは待機中の要求を破棄し、キューを保持していた場合は `Sync` と、トランザクション中であれば `ROLLBACK` を実行してから解放する。

### ほかのタブへの DB の引き継ぎ

- 後のタブは `takeOver` で期限（5 秒後、`TAKEOVER_TIMEOUT_MS`）つきの合図を `BroadcastChannel` に送り、ロックの列に並ぶ。  
  5 秒で取れないときは `false` を返し、ロックを奪わない。
- 先のタブは、期限までの残りが 3 秒（`HANDOVER_WAIT_MS`）より短い合図を捨てる。  
  後のタブが諦めた後に、先のタブの確定していないトランザクションだけが取り消されるのを防ぐため。
- 先のタブは `status` を `switched` にして新しい要求を断り、Worker に DB を閉じさせる。  
  3 秒で閉じないときは Worker を終了し、ロックを返す。
- Worker は実行中の要求の終わりを待ち、待っている要求を捨て、開いたトランザクションを取り消して PGlite を閉じる。
- `clear` の削除の途中で合図が届いたときは、削除が終わってからロックを返す。

## Constraints

- PGlite を読み込めないとき、初期データの SQL が失敗したとき、Web Worker を作成できないときは、`run` と `exchange` が `error` を返し、Web Worker を終了する。次の要求で作り直す。
- Web Worker が異常終了したときは `status` を `stopped` にし、待機中の要求に `error` を返す。次の要求で作り直し、`status` を `ready` に戻す。終了と `error` を返す処理は 1 つの関数に置く。
- `status` は `ready`、`stopped`、`in-use`、`switched` のいずれかをとる。  
  `in-use` はほかのタブがロックを持つため DB を開けない状態、`switched` は使っていた DB を閉じてほかのタブに渡した状態である。  
  どちらも次の要求か `takeOver` でロックを取れると `ready` に戻る。  
  `switched` で実行中の要求を 3 秒で止めたときは `interrupted` を持つ。
- Web Worker から種類または必須の値が想定と異なるメッセージが届いたときも、異常終了と同じ扱いにする。
- 保存する DB は、保存名ごとの排他の Web Locks を取ってから Web Worker を作る。  
  通常の要求は `ifAvailable` で取り、`takeOver` はロックの列に並ぶ。  
  ロックを取れないときは Web Worker を作らず、`phase` を `idle` にして、`run`、`exchange`、`claim` が理由の `error` を返す。  
  次の要求でロックを取り直す。  
  取ったロックは Web Worker の停止、読み込みの失敗、`clear` では返さない。  
  ほかのタブから合図が届くと、DB を閉じてロックを返す。
  - ルートの ADR: [one-tab-per-database](../../docs/adr/one-tab-per-database.md)
- 1 回の実行の途中で Web Worker を終了すると、その実行の中で `COMMIT` した行も残らない。  
  PGlite が IndexedDB に書き出すのは、1 回の実行が終わった後の 1 回だけのため。  
  切り替えの 3 秒の打ち切りと、実行中の再読み込みで起きる。  
  前に終わった実行の行は残る。
- ロックを取ってから `onClaim` の処理が終わるまでに届いた合図は捨てる。  
  頼んだ側は 5 秒で応答が無く終わり（画面では `別のタブが応答しません` の表示になる）、もう一度押すと進む。  
  行は消えない。
- Web Locks が無いときと、ロックの要求が失敗したときは、ロック無しで開き、失敗を `console.error` に残す。  
  保存しない DB はロックを取らない。
- 保存する DB（`idb://node/<埋め込みの ID>`）では、初期データの SQL を、マーカーの無い DB にだけ実行する。マーカーは DB のコメントとして、初期データの SQL と同じ実行で書き込む。記事の初期データの SQL が変わっても、保存済みの DB を使い続ける。
- `clear` はロックを持たないときは先に取り、取れないときは Web Worker も DB も変えずに失敗する。  
  ロックを持つときは Web Worker を終了し、IndexedDB の DB を削除する。  
  ロックを持たない別のタブが同じ DB を開いていて削除が `blocked` になったときは失敗する。  
  IndexedDB は止めた削除を取り消せないため、そのタブが DB を閉じた後に削除される。
- ビルドは Web Worker の出力を `pglite-worker-<hash>.js` の 1 ファイルにまとめ、チャンクを分割しない。WebKit は Web Worker が読み込むスクリプトにも COEP を求めるため。`check:worker-imports` が、このファイルに読み込みが無いことを確認する。
- React と、workspace のどの package にも dependencies で依存しない。
