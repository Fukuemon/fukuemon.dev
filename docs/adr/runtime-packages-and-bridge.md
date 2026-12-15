# 実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する

## 決定

- 実行環境の処理は、実行環境ごとの package に置く。
- 実行環境を登録する口と実行環境の間のつなぎは、`@fukuemon/runtime-bridge` に置く。
- 記録は `subscribe` と `getSnapshot` を持つ store で、操作は関数で公開する。
- 実行環境の間の要求は全てページが中継し、実行環境どうしを直接つながない。

## 理由（Why）

- 画面が実行環境の実装に依らず、実行環境を差し替えても画面を作り直さずに済む。
- 実行環境の処理は React と `apps/playground` に依存せず、依存するライブラリのバージョンと自身のテストで変わる。
- package の依存関係により、画面のコードが `@webcontainer/api` を import できない状態を保てる。

## 捨てた案とトレードオフ

- **不採用案:** 全ての実行環境に同じ 1 つのインターフェースを実装させる案は、SQL と Go が使わない操作を空で実装することになるので採らない。
- **不採用案:** 実行環境の処理を `apps/playground/src/` に置く案は、境界を守る手段が lint だけになるので採らない。
- **不採用案:** つなぎを画面の側に置く案は、つなぎのテストがアプリの中のテストになり、画面のコードがプロセスの入出力を扱うので採らない。
- **受け入れた制約:** package を使うアプリは `apps/playground` の 1 つなので、インターフェースの型を変えるときは package とアプリの両方を直す。
- **受け入れた制約:** 実行環境を足すときは、`@fukuemon/runtime-bridge` につなぎを足す。

## 見直す条件

- 1 つの実行環境で全ての言語を動かすようになり、実行環境の間のつなぎが要らなくなったとき。

## 関連

- [実行環境のつなぎ](../../packages/runtime-bridge/DesignDoc.md)
- [Node の実行環境](../../packages/node-runtime/DesignDoc.md)
- [SQL の実行環境](../../packages/sql-runtime/DesignDoc.md)
- [Go の実行環境](../../packages/go-runtime/DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [pnpm-workspace-monorepo](pnpm-workspace-monorepo.md)
