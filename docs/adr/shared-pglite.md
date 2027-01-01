# ページの Web Worker に PGlite を 1 つだけ動かし、SQL のペイン、Node、Go のコードで共有して IndexedDB に保存する

## 決定

- コードの実行環境の画面では、PGlite を 1 つだけページの Web Worker で動かす。
- SQL ペインと Go のコードは `SqlDatabase` 経由で、Node のコードは実行環境内の Unix ドメインソケットに `pg` で接続して、同じ DB にアクセスする。
- DB は埋め込み ID ごとに IndexedDB に保存する。
- SQL ペイン、Go、Node のコードからの要求はページの 1 つのキューに通し、トランザクションの途中は同じ接続の要求だけを通す。

## 理由（Why）

- 訪問者が SQL ペインで作ったテーブルを、Node と Go のコードから参照できる。
- PGlite を Web Worker で動かすため、重いクエリの実行中も画面の操作を受け付ける。
- Unix ドメインソケットと環境変数で接続先を渡すと、記事のコードが実際のアプリと同じ書き方になる。

## 検討した代替案

- **不採用案**: Node から同じ DB を使う記事でページの PGlite を HTTP で使う案は、記事のコードが `pg` と異なる書き方になるため採用しない。
- **不採用案**: SQL ペインと Node のコードで別の DB を使う案は、SQL ペインで作ったテーブルをコードから参照できないため採用しない。
- **不採用案**: Node の実行環境内で動かす PGlite を使う案は、DB が 2 つになり、npm でインストールする際の転送量と起動時間（WebContainers での試作で 3.1〜4.5 秒）が加わるため採用しない。
- **受け入れた制約**: `localhost:5432` に接続するコードは実行環境内で動かない。
- **受け入れた制約**: 訪問者はターミナルで DB の中継プロセスとファイルを確認でき、プロセスを停止できる。

## 見直す条件

- Node の実行環境内の TCP ソケットで `pg` が接続できるようになったとき。
- SQL ペインで作ったテーブルをコードから参照する記事を載せなくなったとき。

## 関連

- [SQL の実行環境](../../packages/sql-runtime/DesignDoc.md)
- [実行環境のつなぎ](../../packages/runtime-bridge/DesignDoc.md)
- [プレイグラウンドの仕組み](../guide/playground.md)
- [runtime-packages-and-bridge](runtime-packages-and-bridge.md)
- [one-tab-per-database](one-tab-per-database.md)
