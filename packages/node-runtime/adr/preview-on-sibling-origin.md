# unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける

## 決定

- unkernel の Node のプレビューは、`play.fukuemon.dev` と同じサイト（`fukuemon.dev`）の兄弟のサブドメインに置く。
- 兄弟のサブドメインは、1 つの専用の Worker に割り当て、ポートごとには分けない。
- プレビューの origin は、Service Worker、中継のページと、その 2 つが使うスクリプトだけを配り、プレビューの HTTP を Service Worker が受けて、ツールのページへ中継する。ツールのページは、`vm.connect` の上の HTTP/1.1 でゲストに送る。
- ツールのページは、中継のページの iframe の `contentWindow` を、メッセージの送り元の確認に使う。
- 中継のページは、ツールの origin を固定の一覧と照合する。一覧は、本番が `https://play.fukuemon.dev`、開発が `https://dev-play.fukuemon.dev` である。
- Worker は、中継のページの `Content-Security-Policy: frame-ancestors` に、ツールの origin と記事の origin を返す。
  - 記事の origin は、本番が `https://fukuemon.dev`、開発が `https://dev.fukuemon.dev` である。
  - `frame-ancestors` は全ての祖先を照合するためである。
- 中継のページは、記事の origin からのメッセージを受けない。
- Service Worker は、`/__uk/` の `iframe` 以外の遷移（タブで開く遷移のほか、`<object>`、`<embed>`、`<frame>` の文書）を 403 にし、応答に `frame-ancestors` を足す。許す祖先は `'self'`、ツールの origin、記事の origin である。
- プレビューの origin は、シークレットと訪問者のデータを保存しない。
- ゲストのサーバーが設定した Cookie は、ツールのページのメモリに保管し、ツールのページがゲストへの要求に付ける。
  - 保管は実行環境ごとに 1 つで、ポートの間で共有し、実行環境の破棄と同時に消す。
  - `Set-Cookie` は、`HttpOnly` の有無によらず、プレビューの origin へ渡さない。`document.cookie` にも書かない。
- ツールのページは、`/` で始まる `Location` を `/__uk/<port>/` の下のパスに書き換える。

## 理由（Why）

- `allow-same-origin` を付けた iframe を、ツールのページと別の origin で開く条件を満たすため。
- 同じサイトの iframe は、保存領域がトップレベルのページと同じサイトとして扱われ、別のサイトのように分割されないため。
- ほかのサイトが、タブ、`window.open`、別のタブへのフォームの送信でプレビューの URL を開き、ゲストのサーバーに要求を送るのを防ぐため。
- ポートごとに origin を分けるには、ワイルドカードの証明書と Worker のルートが要り、運用が増えるため。
- ブラウザは、Service Worker が作る応答の `Set-Cookie` を適用せず、ページの `fetch` に `Cookie` を付けさせないため。
- プレビューの origin は `fukuemon.dev` のサブドメインで、`document.cookie` に書くと、`Domain` の指定によってほかのホストへ届くため。

## 捨てた案とトレードオフ

- **不採用案:** ツールのページと同じ origin でプレビューを返す案は、プレビューのスクリプトがツールのページと IndexedDB のファイルを操作できるので採らない。
- **不採用案:** `fukuemon.dev` と別のサイトの origin に置く案は、iframe の保存領域がトップレベルのサイトごとに分割され、Service Worker の登録と保存に制限を受ける恐れがあるので採らない。
- **不採用案:** ポートごとにサブドメインを分ける案は、ワイルドカードの証明書と Worker のルートが要るので採らない。
- **受け入れた制約:** 同じ origin に開いた複数のポートのプレビューは、互いの保存領域に届く。
- **受け入れた制約:** プレビューの origin のレスポンスには、ツールのページの COEP（`require-corp`）を満たすヘッダを Service Worker が足し、CORP を返さない外部のリソースはプレビューで読めない。
- **受け入れた制約:** プレビューのスクリプトは、`fukuemon.dev` のサブドメインに Cookie を書け、同じサイトの要求を送れる（SameSite の制限を受けない）。
- **不採用案:** ゲストの preload で `Set-Cookie` を別名のヘッダに載せ替える案は、Node のサーバーでしか動かないので採らない。
- **不採用案:** 教材から Cookie を除く案は、`state` がブラウザと結び付かず、訪問者が書いた Cookie のコードも動かないので採らない。
- **受け入れた制約:** Cookie の `SameSite` を判定できない。ほかのページが開いた iframe からゲストに届いた要求にも、Cookie が付く。
- **受け入れた制約:** サーバーが設定した Cookie は、`HttpOnly` が無くても `document.cookie` で読めない。プレビューのスクリプトが `document.cookie` に書いた Cookie は、ゲストのサーバーに届かない。
- **受け入れた制約:** 同じ origin のほかのポートのプレビューは、Cookie の付いた要求を送り、応答を読める。
- **受け入れた制約:** `__Host-` と `__Secure-` の接頭辞の条件、`Partitioned`、有効期限の 400 日の上限を確認しない。
- **受け入れた制約:** `http://localhost:<port>/` の形の絶対 URL の `Location` は書き換えず、プレビューは origin の外へ移動する。
- **受け入れた制約:** WebSocket のハンドシェイクには、保管した Cookie が付かない。
- **受け入れた制約:** `fetch` の `credentials: "omit"` を見分けず、要求に Cookie を付け、応答の `Set-Cookie` も保管する。
- **受け入れた制約:** 開発環境と本番環境のそれぞれに、プレビュー用のホスト名と Worker が増える。
- **受け入れた制約:** ほかのページが iframe でプレビューの URL を開くと、`frame-ancestors` は表示を止めるが、要求は Service Worker に届けばゲストに渡る。
  - 同じサイトのページと、ストレージを分割しないブラウザの別のサイトが当たる。

## 見直す条件

- プレビューの origin に、シークレットか訪問者のデータを保存する機能を足すとき。
- ブラウザが、同じサイトの iframe の Service Worker に制限を掛けたとき。
- https の別 origin で、Service Worker の中継と WebSocket の中継が動かないと分かったとき。
- `fukuemon.dev` のどこかで、Cookie の認証を使い始めるとき。
- `SameSite` か、`document.cookie` とサーバーの Cookie の受け渡しを見せる教材を足すとき。
- 訪問者がポートごとの保存領域の分離を求めるようになったとき。

## 関連

- [Node の実行環境](../DesignDoc.md)
- [node-runtime-with-unkernel](node-runtime-with-unkernel.md)
- [playground-origin-boundary](../../../docs/adr/playground-origin-boundary.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [subdomains-and-workers](../../../docs/adr/subdomains-and-workers.md)
- 出典: [Chrome: Storage Partitioning](https://developer.chrome.com/docs/privacy-sandbox/storage-partitioning)
