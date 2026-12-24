# ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する

## 決定

- コードの実行環境の画面は、PGlite を 1 つだけページの Web Worker で動かす。
- SQL のペインと Go のコードは `SqlDatabase` 経由で、Node のコードは実行環境の中の Unix ドメインソケットに `pg` で接続して、同じ DB に届く。
- DB は、埋め込みの ID ごとに IndexedDB に保存する。
- SQL のペイン、Go、Node のコードの要求はページの 1 つのキューに通し、トランザクションの途中は同じ接続の要求だけを通す。

## 理由（Why）

- 訪問者が SQL のペインで作ったテーブルを、Node と Go のコードから読める。
- PGlite を Web Worker で動かすので、重いクエリの間も画面の操作を受け付ける。
- Unix ドメインソケットと環境変数で接続先を渡すと、記事のコードが本物のアプリと同じ書き方になる。

## 捨てた案とトレードオフ

- **不採用案:** Node から同じ DB を使う記事でページの PGlite を HTTP で使う案は、記事のコードが `pg` と違う書き方になるので採らない。
- **不採用案:** SQL のペインと Node のコードで別の DB を使う案は、SQL のペインで作ったテーブルをコードから読めないので採らない。
- **不採用案:** Node の実行環境の中で動かす PGlite を使う案は、DB が 2 つになり、npm で入れる転送量と起動の時間（WebContainers での試作で 3.1〜4.5 秒）が加わるので採らない。
- **受け入れた制約:** `localhost:5432` に接続するコードは、実行環境の中で動かない。
- **受け入れた制約:** 訪問者は、端末で DB の中継のプロセスとファイルを見られ、プロセスを止められる。

## 見直す条件

- Node の実行環境の中の TCP のソケットで、`pg` が接続できるようになったとき。
- SQL のペインで作ったテーブルを、コードから読む記事を載せなくなったとき。

## 関連

- [SQL の実行環境](../../packages/sql-runtime/DesignDoc.md)
- [実行環境のつなぎ](../../packages/runtime-bridge/DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [runtime-packages-and-bridge](runtime-packages-and-bridge.md)
