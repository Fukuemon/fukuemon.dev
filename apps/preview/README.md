# apps/preview

`preview.fukuemon.dev` の Worker である。  
Node のペインの unkernel のプレビューを受ける、中継ページと Service Worker を配信する。  
設計とメッセージの形は [packages/node-runtime/DesignDoc.md](../../packages/node-runtime/DesignDoc.md#プレビューの-origin) にある。

## 環境

| 項目                              | prod                        | dev                             |
| --------------------------------- | --------------------------- | ------------------------------- |
| Worker                            | `fukuemon-dev-preview`      | `fukuemon-dev-preview-dev`      |
| custom domain                     | `preview.fukuemon.dev`      | `dev-preview.fukuemon.dev`      |
| メッセージを受ける origin         | `https://play.fukuemon.dev` | `https://dev-play.fukuemon.dev` |
| 記事の埋め込みで祖先になる origin | `https://fukuemon.dev`      | `https://dev.fukuemon.dev`      |

2 つの origin は `wrangler.jsonc` の `vars.TOOL_ORIGIN` と `vars.SITE_ORIGIN` が持つ。  
中継ページの `frame-ancestors` はこの 2 つを許可し、メッセージは `TOOL_ORIGIN` からだけを受け取る。  
Service Worker のレスポンスと、戻るための HTML の `frame-ancestors` は `'self'` とこの 2 つを許可する。

## 配信するパス

| パス               | 内容                                |
| ------------------ | ----------------------------------- |
| `/__relay/<port>`  | 中継ページ                          |
| `/__relay.js`      | 中継ページのスクリプト              |
| `/__uk/sw.js`      | Service Worker                      |
| `/__uk/ws-shim.js` | プレビューの WebSocket を差し替える |

- どのレスポンスにも、`Cross-Origin-Embedder-Policy: require-corp` と `Cross-Origin-Resource-Policy: cross-origin` を付ける。
- 上の表に無いパスは、`Referer` が同じ origin の `/__uk/<port>/` か `/__relay/<port>` なら、`/__uk/<port>/<path>` へ 307 でリダイレクトする。
- `Referer` でポートが決まらない iframe の `GET` 遷移には、親の中継ページのポートを読んで戻る HTML を 404 で返す。それ以外は本文の無い 404 を返す。
- `/__uk/<port>/` 配下のリクエストは、Service Worker が受けてツールページへ中継する。Worker に届いたリクエストには 404 を返す。

## ビルドと配信

`src/client/` のスクリプトは、`pnpm --filter @fukuemon/preview run build` で `dist/` に出力する。  
`deploy` と `deploy:dev` はビルドを行わないため、配信の前にビルドする。  
配信は `.github/workflows/deploy-preview.yml` で行う。  
例外として、`prod` の初回だけは `main` へのマージの前にローカル環境からビルドして配信する。  
手順は [context/operations/deploy.md](../../context/operations/deploy.md#本番の-runtime-images-と-preview-の初回作成) にある。

## 未確認の項目

自動テストでは、ブラウザの機能を代替オブジェクトに置き換えている。  
次の項目は確認していない。

1. 製品版の Chrome、Safari、Firefox で、Service Worker の登録と中継が動くこと。
2. 実際の証明書の別 origin で、記事の埋め込みを含めて、中継ページが表示されること。
3. ツールページ側の実装と組み合わせて、HTTP と WebSocket の中継が動くこと。
