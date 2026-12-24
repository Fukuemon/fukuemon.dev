# コードを動かすツールを /code/ の 1 つの画面にまとめ、使う実行環境を search params で選ぶ

## 決定

- Node、SQL、Go、シェルは `/code/` の 1 つの画面にまとめ、出すペインとページを開いたときに起動する実行環境を search params の `runtimes` で選ぶ。
- 記事のプロジェクトは search params の `project` で選び、記事から開かないサンプルは `sample` で選ぶ。
- 画面の中でサンプルを切り替えるときも、切り替え先の `runtimes` と `sample` の URL へページを読み直す。

## 理由（Why）

- 実行環境の間のつなぎ（Go のサーバーのプレビュー、Go から PGlite、IDE とシェル）を 1 つのページの中に置ける。
- SQL だけの記事のように、使わない実行環境を起動せずに開ける。
- ページを読み直すと URL が開いているサンプルと一致し、共有と戻るボタンが同じ規則で動く。
- WebContainers はページに 1 つしか起動できない。unkernel の Node の実行環境を 1 つのページに複数起動できるかは未確認である。

## 捨てた案とトレードオフ

- **不採用案:** ツールごとに `/node/`、`/sql/`、`/go/` の別の画面に分ける案は、実行環境の間のつなぎを 1 つのページの中に置けないので採らない。
- **不採用案:** サンプルを切り替えるときにページを読み直さずに実行環境を起動し直す案は、開いているサンプルと URL を合わせる処理が別に要るので採らない。
- **不採用案:** 使う実行環境を埋め込みの JSON の中だけに書く案は、JSON を読む前に起動する実行環境を決められず、サンプルの URL で実行環境を絞れないので採らない。
- **受け入れた制約:** `/code/` に cross-origin isolation のヘッダを返すため、`sql` や `go` を埋め込む記事でも、CORP を返さない外部のリソースを置けない。

## 見直す条件

- 実行環境の間のつなぎが不要になり、ツールごとに独立した画面へ分けても動かせるようになったとき。
- サンプルを切り替えるときに URL を書き換えて実行環境を作り直す利点が、ページを読み直す手間を上回ったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../../../docs/design/features/playground-code/DesignDoc.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [embed-runtimes-for-database-node](../../../docs/adr/embed-runtimes-for-database-node.md)
- [same-url-for-embed-and-top-level](same-url-for-embed-and-top-level.md)
