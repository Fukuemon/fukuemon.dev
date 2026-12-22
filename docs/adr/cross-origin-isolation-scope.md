# cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す

## 決定

- `play.fukuemon.dev` は、`/code/*` に COOP、COEP、CORP を返し、そのページが作る Web Worker のスクリプトに COEP を返す。
- `fukuemon.dev` は、コードの実行環境を埋め込む記事の URL にだけ COOP と COEP を返し、`apps/web` のビルドがその URL を `_headers` に書く。
- unkernel のプレビューの origin（`preview.fukuemon.dev`）は、全ての応答に COEP（`require-corp`）と CORP（`cross-origin`）を返す。
- 記事の iframe は訪問者がボタンを押してから作り、`allow="cross-origin-isolated"` を付ける。

## 理由（Why）

- ヘッダを全てのページに返すと、CORP を返さない外部のリソースがブロックされ、別の origin のページを iframe で読み込むツールが動かない。
- 親の記事のページがヘッダを返さないと、iframe の中の WebContainers が起動しない。
- COEP が `require-corp` のページは、COEP を返さない Web Worker のスクリプトを読まず、Web Worker を起動しない。
- ボタンを押すまで iframe を作らなければ、実行環境の読み込みが記事の最初の表示を遅らせない。

## 捨てた案とトレードオフ

- **不採用案:** 記事にはリンクだけを置き、実行環境を `play.fukuemon.dev` のページで開く案は、記事の文と実行環境を並べて読めないので採らない。
- **不採用案:** 埋め込む記事に `COEP: credentialless` を返す案は、WebKit が対応せず WebContainers が起動しないので採らない。
- **受け入れた制約:** コードの実行環境を埋め込む記事では、CORP を返さない外部の画像と、COEP を返さない外部の埋め込みを使えない。
- **受け入れた制約:** isolation のヘッダを返すページが作る Web Worker を足すときは、出力の名前を固定し、`_headers` にそのパスを足す。

## 見直す条件

- Node の実行環境が cross-origin isolation を求めなくなったとき。
- 主要なブラウザが `COEP: credentialless` で WebContainers を起動できるようになったとき。

## 関連

- [レスポンスヘッダ](../../context/operations/headers.md)
- [packages/node-runtime の preview-on-sibling-origin](../../packages/node-runtime/adr/preview-on-sibling-origin.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [apps/playground/public/\_headers](../../apps/playground/public/_headers)
- [apps/web/src/features/playground-catalog/isolation-headers.adapter.ts](../../apps/web/src/features/playground-catalog/isolation-headers.adapter.ts)
- [playground-as-one-app](playground-as-one-app.md)
- 出典: [WebContainers: Configuring Headers](https://webcontainers.io/guides/configuring-headers)
