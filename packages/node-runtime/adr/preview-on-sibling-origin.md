# unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける

## 決定

### origin の配置とリクエストの中継

- unkernel の Node のプレビューは、`play.fukuemon.dev` と同じサイト（`fukuemon.dev`）の兄弟サブドメインに置く。
- 兄弟サブドメインは 1 つの専用 Worker に割り当て、ポートごとには分けない。
- プレビューの origin は、Service Worker、中継ページ、およびその 2 つが使うスクリプトだけを配信する。
- プレビューの HTTP リクエストは Service Worker が受けてツールのページへ中継し、ツールのページが `vm.connect` 上の HTTP/1.1 でゲストに送る。
- プレビューの origin には、シークレットと訪問者のデータを保存しない。

### 送信元確認と frame-ancestors

- ツールのページは、中継ページの iframe の `contentWindow` をメッセージ送信元の確認に使う。
- 中継ページはツールの origin を固定の一覧と照合し、記事の origin からのメッセージは受けない。
  - 固定の一覧は、本番が `https://play.fukuemon.dev`、開発が `https://dev-play.fukuemon.dev` である。
- Worker は、中継ページの `Content-Security-Policy: frame-ancestors` にツールの origin と記事の origin を返す。
  - 記事の origin は、本番が `https://fukuemon.dev`、開発が `https://dev.fukuemon.dev` とする。
  - `frame-ancestors` は全ての祖先を照合するため。
- Service Worker は `/__uk/` に対する `iframe` 以外の遷移（タブで開く遷移のほか、`<object>`、`<embed>`、`<frame>` の文書）を 403 にし、レスポンスに `frame-ancestors` を追加する。
  - 許可する祖先は `'self'`、ツールの origin、記事の origin とする。

### Cookie とリダイレクトの扱い

- ゲストのサーバーが設定した Cookie はツールのページのメモリに保管し、ツールのページがゲストへのリクエストに付ける。
  - 保管領域は実行環境ごとに 1 つで、ポート間で共有し、実行環境の破棄と同時に削除する。
  - `Set-Cookie` は `HttpOnly` の有無によらずプレビューの origin へ渡さず、`document.cookie` にも書き込まない。
- ツールのページは、`/` で始まる `Location` を `/__uk/<port>/` 配下のパスに書き換える。

## 理由（Why）

- `allow-same-origin` を付けた iframe を、ツールのページと別の origin で開く条件を満たすため。
- 同じサイトの iframe は、保存領域がトップレベルのページと同じサイトとして扱われ、別サイトのように分割されないため。
- ほかのサイトが、タブ、`window.open`、別のタブへのフォーム送信でプレビューの URL を開き、ゲストのサーバーにリクエストを送るのを防ぐため。
- ポートごとに origin を分けるにはワイルドカード証明書と Worker のルートが必要になり、運用負荷が増えるため。
- ブラウザは、Service Worker が作るレスポンスの `Set-Cookie` を適用せず、ページの `fetch` に `Cookie` を付けさせないため。
- プレビューの origin は `fukuemon.dev` のサブドメインであり、`document.cookie` に書き込むと `Domain` の指定によってほかのホストへ送信されるため。

## 捨てた案とトレードオフ

- **不採用案**: ツールのページと同じ origin でプレビューを返す案は、プレビューのスクリプトがツールのページと IndexedDB のファイルを操作できるため採用しない。
- **不採用案**: `fukuemon.dev` と別サイトの origin に置く案は採用しない。iframe の保存領域がトップレベルのサイトごとに分割され、Service Worker の登録と保存に制限を受ける恐れがあるため。
- **不採用案**: ポートごとにサブドメインを分ける案は、ワイルドカード証明書と Worker のルートが必要になるため採用しない。
- **不採用案**: ゲストの preload で `Set-Cookie` を別名のヘッダに載せ替える案は、Node のサーバーでしか動作しないため採用しない。
- **不採用案**: 教材から Cookie を除く案は、`state` がブラウザと結び付かず、訪問者が書いた Cookie のコードも動作しないため採用しない。
- **受け入れた制約**: 同じ origin に開いた複数のポートのプレビューは、互いの保存領域にアクセスできる。
- **受け入れた制約**: プレビューの origin のレスポンスにはツールのページの COEP（`require-corp`）を満たすヘッダを Service Worker が追加するため、CORP を返さない外部リソースはプレビューで読み込めない。
- **受け入れた制約**: プレビューのスクリプトは `fukuemon.dev` のサブドメインに Cookie を書き込め、同じサイトのリクエストを送れる（SameSite の制限を受けない）。
- **受け入れた制約**: Cookie の `SameSite` を判定できず、ほかのページが開いた iframe からゲストに届いたリクエストにも Cookie が付く。
- **受け入れた制約**: サーバーが設定した Cookie は `HttpOnly` が無くても `document.cookie` で読めない。プレビューのスクリプトが `document.cookie` に書き込んだ Cookie は、ゲストのサーバーに届かない。
- **受け入れた制約**: 同じ origin のほかのポートのプレビューは、Cookie の付いたリクエストを送り、レスポンスを読める。
- **受け入れた制約**: `__Host-` と `__Secure-` の接頭辞の条件、`Partitioned`、有効期限の 400 日の上限を確認しない。
- **受け入れた制約**: `http://localhost:<port>/` の形の絶対 URL の `Location` は書き換えず、プレビューは origin の外へ移動する。
- **受け入れた制約**: WebSocket のハンドシェイクには、保管した Cookie が付かない。
- **受け入れた制約**: `fetch` の `credentials: "omit"` を判別せず、リクエストに Cookie を付け、レスポンスの `Set-Cookie` も保管する。
- **受け入れた制約**: 開発環境と本番環境のそれぞれに、プレビュー用のホスト名と Worker が増える。
- **受け入れた制約**: ほかのページが iframe でプレビューの URL を開くと、`frame-ancestors` が表示を止めるものの、リクエストが Service Worker に届けばゲストに渡る。
  - 同じサイトのページと、ストレージを分割しないブラウザの別のサイトが当たる。

## 見直す条件

- プレビューの origin に、シークレットか訪問者のデータを保存する機能を追加するとき。
- ブラウザが、同じサイトの iframe の Service Worker に制限を掛けたとき。
- https の別 origin で、Service Worker の中継と WebSocket の中継が動作しないと分かったとき。
- `fukuemon.dev` のどこかで、Cookie の認証を使い始めるとき。
- `SameSite` か、`document.cookie` とサーバーの Cookie の受け渡しを見せる教材を追加するとき。
- 訪問者がポートごとの保存領域の分離を求めるようになったとき。

## 関連

- [Node の実行環境](../DesignDoc.md)
- [node-runtime-with-unkernel](node-runtime-with-unkernel.md)
- [playground-origin-boundary](../../../docs/adr/playground-origin-boundary.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [subdomains-and-workers](../../../docs/adr/subdomains-and-workers.md)
- 出典: [Chrome: Storage Partitioning](https://developer.chrome.com/docs/privacy-sandbox/storage-partitioning)
