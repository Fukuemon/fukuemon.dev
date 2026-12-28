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

`@fukuemon/sql-runtime` は、訪問者の SQL を、ブラウザの中の PGlite で実行する。  
SQL のパネルと、訪問者の Node のコードは、ページに 1 つの PGlite を共有する。  
ツールのページのメインスレッドでは SQL を実行せず、PGlite を Web Worker で動かす。

- packages/sql-runtime の ADR: [DB の記事の SQL を、ブラウザの中で動く PGlite で実行する](adr/pglite.md)

- ルートの ADR: [ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する](../../docs/adr/shared-pglite.md)

## Scope

持つもの。

- `SqlDatabase`、`WireProtocolDatabase`、`Store` と、結果とエラーの型
- PGlite で SQL を実行し、`SqlResponse` にする関数（`runSql`）
- `SqlDatabase` から、テーブル、列、型、主キー、外部キー、NOT NULL を読む関数（`readSchema`）
- PGlite を Web Worker で動かす実装（`createBrowserDatabase`）と、要求のキュー
- DB の中身の IndexedDB への保存と、初期の状態に戻す処理

持たないもの。

- 結果の表示。`apps/playground` の `sql/` が持つ。
- Node のコードの接続を中継する処理。[@fukuemon/runtime-bridge](../runtime-bridge/DesignDoc.md) が持つ。
- いつ PGlite を読み込むか。[プレイグラウンドの Design Doc](../../apps/playground/DesignDoc.md#保存) が持つ。

## Structure and Flow

エントリーポイントは次のとおり。

| エントリーポイント              | 中身                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `@fukuemon/sql-runtime`         | 型と、`runSql` と `readSchema`。PGlite からは型だけを import し、DOM と Worker の API を使わない                                      |
| `@fukuemon/sql-runtime/worker`  | PGlite を Web Worker で動かす `SqlDatabase` と `WireProtocolDatabase` の実装。Web Worker のスクリプトは `src/worker/worker.ts`        |
| `@fukuemon/sql-runtime/testing` | 同じプロセスで handler と PGlite を動かすテスト用の DB（`createInProcessDatabase`）。停止、読み込みと削除の失敗、応答の保留を起こせる |

型は `src/index.ts` にある。
`Store` は、ほかの実行環境の package とキャンバスも同じ形を使う（`subscribe` と `getSnapshot`）。

- `run` は SQL を受け、文ごとの結果（`results`）か `error` を返す。SQL の失敗でも、DB が止まっているときでも、Promise を失敗させない。
- `exchange` は、Node のコードの接続の ID と、Postgres のワイヤプロトコルのメッセージを受け、応答のバイト列を返す。
- `probe` は判定用の SQL を受け、判定ごとに乱数の名前の拡張クエリを送り、Sync の後に文を閉じる。最初の行を返し、失敗したときと行が無いときは `undefined` を返す。利用者の準備済み文と、接続の無名の準備済み文は消さない。
- Web Worker で動かす実装は、ほかに読み込みの段階の store（`idle`、`loading`、`seeding`、`ready`、`failed`）、読み込みを始める関数、初期の状態に戻す `clear` を持つ。Web Worker は、最初に読み込みか `run`、`exchange`、`probe` のいずれかを呼んだときに作る。

`runSql` は、次のとおり結果を作る。

- 複数の文を渡したときは、文ごとの結果を返す。Web Worker で動かす実装は、最後の文のほかの結果の `rows` を空にしてから送る。
- 1 つの文が失敗したときは、`ROLLBACK` を流して全部を取り消す。SQL の中の `BEGIN` が失敗したまま残ると、次の SQL が全て失敗するためである。`ROLLBACK` も失敗したときは、元のエラーを返す。
- 1 つの結果は先頭の 100,000 行までにし、`totalRows` と `truncated` で切ったことを示す。
  - apps/playground の ADR: [SQL の結果を 100,000 行まで全て返し、ページ送りで見られるようにする](../../apps/playground/adr/sql-result-rows.md)
- `json` と `jsonb` のセルは、`JSON.parse` せず Postgres が返す文字列のまま持つ（`withLosslessJson`）。`JSON.parse` は、安全な整数の範囲を超える値の桁を落とすためである。

`readSchema` は、次のとおりスキーマを読む。

- `run` に 1 つの文を渡して読む。Web Worker で動かす実装は、最後の文の行だけを送るためである。
- search_path で見えるテーブルを名前の順に、列を定義の順に返す。列の無いテーブルも返す。
- 外部キーは、制約ごとに参照する側の列と、参照先のテーブルと列を返す。複合キーは制約の列の順に対応させる。
- テーブルと、外部キーの参照先のテーブルには、OID を付ける。別のスキーマにある同じ名前のテーブルを、名前では見分けられないためである。
- 読めないときも Promise を失敗させず、`error` を返す。

Web Worker は、`run`、`exchange`、`probe` を 1 つのキューに並べ、PGlite に 1 つずつ渡す。

- 応答の最後の `ReadyForQuery` がトランザクションの中を示す間は、その接続の要求だけを通す。
- ほかの接続のトランザクションの間に来た `run` は、30 秒待っても始まらないときに `error` を返す。`exchange` と `probe` は上限なしで、開いたトランザクションが閉じるまで待つ。
- `Terminate` は PGlite に渡さない。PGlite は `Terminate` に `ReadyForQuery` を返さず、その接続がキューを持ち続けるためである。
- 接続が閉じたときは、待っている要求を捨て、キューを持っていたら `Sync` と、トランザクションの中なら `ROLLBACK` を流してから空ける。

## Constraints

- PGlite を読み込めないとき、初期データの SQL が失敗したとき、Web Worker を作れないときは、`run` と `exchange` が `error` を返し、Web Worker を終了する。次の要求で作り直す。
- Web Worker が異常終了したときは、`status` を `stopped` にし、待っている要求に `error` を返す。次の要求で作り直し、`status` を `ready` に戻す。終了と `error` を返す処理は 1 つの関数に置く。
- Web Worker から、種類か必須の値が違うメッセージが届いたときも、異常終了と同じ扱いにする。
- 保存する DB（`idb://node/<埋め込みの ID>`）では、初期データの SQL を、印の無い DB にだけ流す。印は DB のコメントで、初期データの SQL と同じ実行で書く。記事の初期データの SQL が変わっても、保存した DB を使い続ける。
- `clear` は、Web Worker を終了し、IndexedDB の DB を消す。ほかのタブが同じ DB を開いていて削除が `blocked` になったときは失敗する。IndexedDB は止めた削除を取り消せないので、ほかのタブが DB を閉じた後に消える。
- ビルドは、Web Worker の出力を `pglite-worker-<hash>.js` の 1 つのファイルにし、チャンクを分けない。WebKit は Web Worker が読むスクリプトにも COEP を求めるためである。`check:worker-imports` が、このファイルに読み込みが無いことを確認する。
- React と、workspace のどの package にも dependencies で依存しない。

## Open Questions

- なし
