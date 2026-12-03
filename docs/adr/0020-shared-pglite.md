# ADR-0020: ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する

コードの実行環境の画面は、PGlite を 1 つだけ Web Worker で動かす。  
SQL のペインと Go のコードは `SqlDatabase` で、Node のコードは実行環境の中の Unix ドメインソケットに `pg` で接続して同じ DB に届き、DB は埋め込みの ID ごとに IndexedDB に保存する。  
訪問者が SQL のペインで作ったテーブルをコードから読め、重いクエリの間も画面の操作を受け付けるためである。

## Considered Options

- Node から同じ DB を使う記事は、ページの PGlite を HTTP で使う: 記事のコードが `pg` と違う書き方になるので、やめた。
- SQL のペインと Node のコードで別の DB を使う: SQL のペインで作ったテーブルをコードから読めないので、やめた。
- WebContainers の中で動かす PGlite を使う: DB が 2 つになり、npm で入れる転送量と 3.1〜4.5 秒の起動が加わるので、やめた。
