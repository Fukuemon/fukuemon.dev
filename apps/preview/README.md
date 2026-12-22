# apps/preview

`preview.fukuemon.dev` の Worker である。
Node のペインの unkernel のプレビューを受ける、中継のページと Service Worker を配る。
設計とメッセージの形は [packages/node-runtime/DesignDoc.md](../../packages/node-runtime/DesignDoc.md#プレビューの-origin) にある。

## 環境

| 項目                              | prod                        | dev                             |
| --------------------------------- | --------------------------- | ------------------------------- |
| Worker                            | `fukuemon-dev-preview`      | `fukuemon-dev-preview-dev`      |
| custom domain                     | `preview.fukuemon.dev`      | `dev-preview.fukuemon.dev`      |
| メッセージを受ける origin         | `https://play.fukuemon.dev` | `https://dev-play.fukuemon.dev` |
| 記事の埋め込みで祖先になる origin | `https://fukuemon.dev`      | `https://dev.fukuemon.dev`      |

2 つの origin は、`wrangler.jsonc` の `vars.TOOL_ORIGIN` と `vars.SITE_ORIGIN` が持つ。
中継のページの `frame-ancestors` は 2 つを許し、メッセージは `TOOL_ORIGIN` からだけを受ける。
Service Worker の応答と、戻るための HTML の `frame-ancestors` は、`'self'` と 2 つを許す。

## 返すパス

| パス               | 中身                                |
| ------------------ | ----------------------------------- |
| `/__relay/<port>`  | 中継のページ                        |
| `/__relay.js`      | 中継のページのスクリプト            |
| `/__uk/sw.js`      | Service Worker                      |
| `/__uk/ws-shim.js` | プレビューの WebSocket を差し替える |

- どの応答にも、`Cross-Origin-Embedder-Policy: require-corp` と `Cross-Origin-Resource-Policy: cross-origin` を付ける。
- 上の表に無いパスは、`Referer` が同じ origin の `/__uk/<port>/` か `/__relay/<port>` なら、`/__uk/<port>/<path>` へ 307 で戻す。
- `Referer` でポートが決まらない iframe の `GET` の遷移には、親の中継のページのポートを読んで戻る HTML を 404 で返す。それ以外は本文の無い 404 にする。
- `/__uk/<port>/` の下の要求は、Service Worker が受けてツールのページへ中継する。Worker に届いたものは 404 にする。

## ビルドと配信

`src/client/` のスクリプトは、`pnpm --filter @fukuemon/preview run build` が `dist/` に出す。
`deploy` と `deploy:dev` はビルドをしないので、配信の前にビルドする。
配信は `.github/workflows/deploy-preview.yml` で行う。

## 未確認の項目

自動テストは、ブラウザの機能を代わりのオブジェクトに置き換えている。
次の項目は確認していない。

1. 製品版の Chrome、Safari、Firefox で、Service Worker の登録と中継が動く。
2. 実際の証明書の別 origin で、記事の埋め込みを含めて、中継のページが表示される。
3. ツールのページの側の実装と組み合わせて、HTTP と WebSocket の中継が動く。
