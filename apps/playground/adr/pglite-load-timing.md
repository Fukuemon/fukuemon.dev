# PGlite を、SQL のパネルだけを出すページでは開いたときに、Node の実行環境と一緒のページでは初めて使うときに読み込む

## 決定

- PGlite は、SQL のパネルだけを表示するページではページを開いたときに読み込み、Node の実行環境と一緒のページでは SQL の実行またはコードからの初回 DB 接続時に読み込む。
- Node の実行環境と一緒のページでは、PGlite の読み込みや初期データの SQL が失敗しても Node の実行環境の起動を失敗にしない。

## 理由（Why）

- SQL だけの記事ではページを開いている間に PGlite の読み込みを済ませ、実行ボタンを押したときの待ち時間を減らせる。
- 単独ページでは SQL のパネルが Node の起動後に表示されるため、開いたときに早く読み込んでも訪問者は使えない。
- 記事の埋め込みでは起動前から SQL のパネルを使えるが、初めて使うときまで読み込みと DB 作成を遅らせると、DB を使わない訪問者の IndexedDB に不要な DB を作らずに済む。

## 捨てた案とトレードオフ

- **不採用案**: `sql` を指定したページは Node の実行環境と一緒でも開いたときに読み込む案は、コードを読むだけの訪問者や DB を使わない訪問者の IndexedDB に不要な DB を作るため採用しない。
- **受け入れた制約**: Node の実行環境と一緒のページでは最初の SQL 実行や DB 接続が PGlite の読み込み時間だけ遅くなり、SQL だけのページでは実行しない訪問者にも PGlite を読み込む。

## 見直す条件

- Node の実行環境と一緒のページで、DB を使わない訪問者に不要な IndexedDB を作らずに PGlite の読み込みだけを先に済ませたくなったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../../../docs/design/features/playground-code/DesignDoc.md)
- [SQL の実行環境](../../../packages/sql-runtime/DesignDoc.md)
- [shared-pglite](../../../docs/adr/shared-pglite.md)
- [embed-runtimes-for-database-node](../../../docs/adr/embed-runtimes-for-database-node.md)
