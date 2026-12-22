# unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける

## 決定

- unkernel の Node のプレビューは、`play.fukuemon.dev` と同じサイト（`fukuemon.dev`）の兄弟のサブドメインに置く。
- 兄弟のサブドメインは、1 つの専用の Worker に割り当て、ポートごとには分けない。
- プレビューの origin は、Service Worker、中継のページと、その 2 つが使うスクリプトだけを配り、プレビューの HTTP を Service Worker が受けて、ツールのページの `vm.fetch` へ中継する。
- ツールのページは、中継のページの iframe の `contentWindow` を、メッセージの送り元の確認に使う。
- 中継のページは、ツールの origin を固定の一覧と照合する。一覧は、本番が `https://play.fukuemon.dev`、開発が `https://dev-play.fukuemon.dev` である。
- Worker は、中継のページの `Content-Security-Policy: frame-ancestors` に、ツールの origin と記事の origin を返す。
  - 記事の origin は、本番が `https://fukuemon.dev`、開発が `https://dev.fukuemon.dev` である。
  - `frame-ancestors` は全ての祖先を照合するためである。
- 中継のページは、記事の origin からのメッセージを受けない。
- Service Worker は、`/__uk/` の `iframe` 以外の遷移（タブで開く遷移のほか、`<object>`、`<embed>`、`<frame>` の文書）を 403 にし、応答に `frame-ancestors` を足す。許す祖先は `'self'`、ツールの origin、記事の origin である。
- プレビューの origin は、シークレットと訪問者のデータを保存しない。

## 理由（Why）

- `allow-same-origin` を付けた iframe を、ツールのページと別の origin で開く条件を満たすため。
- 同じサイトの iframe は、保存領域がトップレベルのページと同じサイトとして扱われ、別のサイトのように分割されないため。
- ほかのサイトが、タブ、`window.open`、別のタブへのフォームの送信でプレビューの URL を開き、ゲストのサーバーに要求を送るのを防ぐため。
- ポートごとに origin を分けるには、ワイルドカードの証明書と Worker のルートが要り、運用が増えるため。

## 捨てた案とトレードオフ

- **不採用案:** ツールのページと同じ origin でプレビューを返す案は、プレビューのスクリプトがツールのページと IndexedDB のファイルを操作できるので採らない。
- **不採用案:** `fukuemon.dev` と別のサイトの origin に置く案は、iframe の保存領域がトップレベルのサイトごとに分割され、Service Worker の登録と保存に制限を受ける恐れがあるので採らない。
- **不採用案:** ポートごとにサブドメインを分ける案は、ワイルドカードの証明書と Worker のルートが要るので採らない。
- **受け入れた制約:** 同じ origin に開いた複数のポートのプレビューは、互いの保存領域に届く。
- **受け入れた制約:** プレビューの origin のレスポンスには、ツールのページの COEP（`require-corp`）を満たすヘッダを Service Worker が足し、CORP を返さない外部のリソースはプレビューで読めない。
- **受け入れた制約:** プレビューのスクリプトは、`fukuemon.dev` のサブドメインに Cookie を書け、同じサイトの要求を送れる（SameSite の制限を受けない）。
- **受け入れた制約:** Service Worker が作る応答の `Set-Cookie` は、Fetch の仕様で禁止されたレスポンスヘッダなので、ブラウザに適用されない。プレビューで使える Cookie は `document.cookie` だけである。サーバーが設定する Cookie に頼る認可コードフローは、動かない恐れがある。
- **受け入れた制約:** 開発環境と本番環境のそれぞれに、プレビュー用のホスト名と Worker が増える。
- **受け入れた制約:** ほかのページが iframe でプレビューの URL を開くと、`frame-ancestors` は表示を止めるが、要求は Service Worker に届けばゲストに渡る。
  - 同じサイトのページと、ストレージを分割しないブラウザの別のサイトが当たる。

## 見直す条件

- プレビューの origin に、シークレットか訪問者のデータを保存する機能を足すとき。
- ブラウザが、同じサイトの iframe の Service Worker に制限を掛けたとき。
- https の別 origin で、Service Worker の中継と WebSocket の中継が動かないと分かったとき。
- `fukuemon.dev` のどこかで、Cookie の認証を使い始めるとき。
- プレビューで、サーバーが設定する Cookie を含む認可コードフローを動かす必要が出たとき。
- 訪問者がポートごとの保存領域の分離を求めるようになったとき。

## 関連

- [Node の実行環境](../DesignDoc.md)
- [node-runtime-with-unkernel](node-runtime-with-unkernel.md)
- [playground-origin-boundary](../../../docs/adr/playground-origin-boundary.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [subdomains-and-workers](../../../docs/adr/subdomains-and-workers.md)
- 出典: [Chrome: Storage Partitioning](https://developer.chrome.com/docs/privacy-sandbox/storage-partitioning)
