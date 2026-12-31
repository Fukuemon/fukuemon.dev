# cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す

## 決定

- `play.fukuemon.dev` は `/code/*` に COOP、COEP、CORP を返し、そのページが生成する Web Worker のスクリプトに COEP を返す。
- `fukuemon.dev` はコードの実行環境を埋め込む記事の URL にだけ COOP と COEP を返し、`apps/web` のビルドがその URL を `_headers` に書き出す。
- unkernel のプレビューの origin（`preview.fukuemon.dev`）は、全てのレスポンスに COEP（`require-corp`）と CORP（`cross-origin`）を返す。
- 記事の iframe は訪問者がボタンを押してから生成し、`allow="cross-origin-isolated"` を付ける。

## 理由（Why）

- ヘッダを全てのページに返すと、CORP を返さない外部リソースがブロックされ、別の origin のページを iframe で読み込むツールが動作しない。
- 親の記事ページがヘッダを返さないと、iframe 内の Node の実行環境が起動しない。
- COEP が `require-corp` のページは、COEP を返さない Web Worker のスクリプトを読み込まず、Web Worker を起動しない。
- ボタンを押すまで iframe を生成しなければ、実行環境の読み込みが記事の初期表示を遅らせない。

## 捨てた案とトレードオフ

- **不採用案**: 記事にはリンクだけを置き、実行環境を `play.fukuemon.dev` のページで開く案は、記事の文と実行環境を並べて読めないため採用しない。
- **不採用案**: 埋め込む記事に `COEP: credentialless` を返す案は、WebKit が対応しておらず Node の実行環境が起動しないため採用しない。
- **受け入れた制約**: コードの実行環境を埋め込む記事では、CORP を返さない外部の画像と、COEP を返さない外部の埋め込みを使えない。
- **受け入れた制約**: isolation のヘッダを返すページが生成する Web Worker を追加するときは、出力ファイル名を固定し、`_headers` にそのパスを追加する。

## 見直す条件

- Node の実行環境が cross-origin isolation を必要としなくなったとき。
- 主要なブラウザが `COEP: credentialless` で Node の実行環境を起動できるようになったとき。

## 関連

- [レスポンスヘッダ](../../context/operations/headers.md)
- [packages/node-runtime の preview-on-sibling-origin](../../packages/node-runtime/adr/preview-on-sibling-origin.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [apps/playground/public/\_headers](../../apps/playground/public/_headers)
- [apps/web/src/features/playground-catalog/isolation-headers.adapter.ts](../../apps/web/src/features/playground-catalog/isolation-headers.adapter.ts)
- [playground-as-one-app](playground-as-one-app.md)
