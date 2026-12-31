# 実行環境ごとの package と、実行環境の間をつなぐ package を置き、記録を store で、操作を関数で公開する

## 決定

- 実行環境の処理は、実行環境ごとの package に置く。
- 実行環境を登録するインターフェースと実行環境間のブリッジは `@fukuemon/runtime-bridge` に置く。
- 記録は `subscribe` と `getSnapshot` を持つ store で公開し、操作は関数で公開する。
- 実行環境間の要求は全てページが中継し、実行環境どうしを直接接続しない。

## 理由（Why）

- 画面が実行環境の実装に依存せず、実行環境を差し替えても画面を作り直さずに済む。
- 実行環境の処理は React と `apps/playground` に依存せず、依存ライブラリのバージョンと自身のテストで変わる。
- package の依存関係により、画面のコードが `unkernel` を直接 import できない状態を保てる。

## 捨てた案とトレードオフ

- **不採用案**: 全ての実行環境に同じ 1 つのインターフェースを実装させる案は、SQL と Go が使わない操作を空で実装することになるため採用しない。
- **不採用案**: 実行環境の処理を `apps/playground/src/` に置く案は、境界を守る手段が lint だけになるため採用しない。
- **不採用案**: ブリッジを画面側に置く案は、ブリッジのテストがアプリ内のテストになり、画面のコードがプロセスの入出力を扱うため採用しない。
- **受け入れた制約**: package を使うアプリは `apps/playground` の 1 つのため、インターフェースの型を変更するときは package とアプリの両方を修正する。
- **受け入れた制約**: 実行環境を追加するときは、`@fukuemon/runtime-bridge` にブリッジを追加する。

## 見直す条件

- 1 つの実行環境で全ての言語を実行するようになり、実行環境間のブリッジが不要になったとき。

## 関連

- [実行環境のつなぎ](../../packages/runtime-bridge/DesignDoc.md)
- [Node の実行環境](../../packages/node-runtime/DesignDoc.md)
- [SQL の実行環境](../../packages/sql-runtime/DesignDoc.md)
- [Go の実行環境](../../packages/go-runtime/DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [pnpm-workspace-monorepo](pnpm-workspace-monorepo.md)
