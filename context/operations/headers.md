---
type: context
title: レスポンスヘッダ
description: 3 つの Worker のレスポンスヘッダとリダイレクト設定、cross-origin isolation、CSP、Mermaid と glightbox の unpkg 読み込み方針
status: stable
governs:
  - apps/web/public/_headers
  - apps/playground/public/_headers
  - apps/playground/public/_redirects
  - apps/docs-site/public/_headers
  - zensical.toml
verified_commit: a41698a2
---

# レスポンスヘッダ

基盤と運用の全体方針は [基盤と運用](../operations.md) にある。  
レスポンスヘッダは、Worker ごとに配信物の `_headers` に書く。

| Worker             | ホスト名            | `_headers`                        |
| ------------------ | ------------------- | --------------------------------- |
| サイト             | `fukuemon.dev`      | `apps/web/public/_headers`        |
| プレイグラウンド   | `play.fukuemon.dev` | `apps/playground/public/_headers` |
| ドキュメントサイト | `docs.fukuemon.dev` | `apps/docs-site/public/_headers`  |

## fukuemon.dev

- cross-origin isolation のヘッダは、isolation を求める実行環境を埋め込む記事の URL にだけ返す。`fukuemon.dev` の全体には返さない。
  - 全体に返すと、CORP を返さない第三者のリソースが一律にブロックされる。
  - `apps/web` のビルドが出力 HTML から Node 実行環境を埋め込むページを集め、`COOP: same-origin` と `COEP: require-corp` の規則を出力 `_headers` の末尾へ足す。`apps/web/public/_headers` には書かない。
  - ビルドは末尾のスラッシュがある URL と無い URL の両方に規則を足す。
  - ADR-0016: [cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す](../../docs/adr/0016-cross-origin-isolation-scope.md)
- `/playground-projects/*` には `Access-Control-Allow-Origin: https://play.fukuemon.dev` を返す。`play.fukuemon.dev` のツールページがプロジェクト JSON を読むため。
  - ADR-0019: [記事の埋め込みの初期ファイルと設定を apps/web のビルドが JSON にし、プレイグラウンドが埋め込みの ID で読む](../../docs/adr/0019-playground-projects-as-json.md)
- HTML に `Cache-Control` を書かない。Workers Static Assets のデフォルト値に任せる。
- `/_astro/*` には `immutable` を書く。ファイル名にハッシュが入るため。
- 全パスに `X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Permissions-Policy`、HSTS（`includeSubDomains` 付き）を返す。CSP は `frame-ancestors 'self'` とする。
  - HTTP で公開するサブドメインが要るときは HSTS から `includeSubDomains` を外す。

## play.fukuemon.dev

- cross-origin isolation のヘッダ（`COOP: same-origin`・`COEP: require-corp`・`CORP: cross-origin`）はコード実行環境のパス（`/code/*`）にだけ返す。
  - ほかのパスに返すと、別の origin のページを iframe で埋め込むツールが動かない。
  - ADR-0016: [cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す](../../docs/adr/0016-cross-origin-isolation-scope.md)
- DB の Web Worker のスクリプト（`/assets/pglite-worker-*`）には `Cross-Origin-Embedder-Policy: require-corp` だけを返す。`/code/*` のページは COEP を返さない Web Worker のスクリプトを読まないため。
- すべてのパスに `fukuemon.dev` と同じ `X-Content-Type-Options`、`Referrer-Policy`、`Strict-Transport-Security` を返す。
  - `Strict-Transport-Security` は `play.fukuemon.dev` を直接開いた訪問者にも届くように返す。apex の `includeSubDomains` は先に `fukuemon.dev` を開いた訪問者にしか届かない。
- すべてのパスに `Content-Security-Policy: frame-ancestors 'self' https://fukuemon.dev` を返す。ほかのサイトがツールページを iframe で埋め込めないようにするため。
  - `fukuemon.dev` と同じ `frame-ancestors 'self'` だけにすると、記事の iframe 埋め込みが動かない。
  - 手元の記事からは、本番の `play.fukuemon.dev` を埋め込めない。
- ツールページはプロジェクト JSON を `https://fukuemon.dev/playground-projects/` から読む。
  - 記事から開く流れを手元で確認するときは、2 つのアプリを `wrangler dev` で配信し、Playwright の `context.route` で両 origin を手元へ転送する。CORS と `frame-ancestors` が本番と同じ origin で働く。
  - JSON を読む origin は `apps/playground` の開発サーバー（`vp dev`）だけで環境変数 `VITE_SITE_ORIGIN` により替えられる。本番ビルドは読まない。
- `/` は `apps/playground/public/_redirects` で `https://fukuemon.dev/playground` へリダイレクトする。

## docs.fukuemon.dev

- すべてのパスに `X-Robots-Tag: noindex` と、`fukuemon.dev` と同じ `X-Content-Type-Options`、`Referrer-Policy`、`Strict-Transport-Security` を返す。
  - noindex はドキュメントサイトを検索結果に載せないために返す。理由は [ドキュメントサイトの Design Doc の Constraints](../../apps/docs-site/DesignDoc.md#constraints) にある。
- 画面仕様書のモック（`/screens/:screen/mocks/*`）とカタログ（`/catalog/*`）以外のパスには `Content-Security-Policy: frame-ancestors 'none'` を返す。埋め込みを許すページは無いので自 origin にも埋め込ませない。
- 画面仕様書のモックとカタログには `Content-Security-Policy: frame-ancestors 'self'` を返す。仕様書のページがモックを、カタログが `iframe.html` を iframe で埋め込むため。
  - `/*` のヘッダを `! Content-Security-Policy` で外してから足す。外さないと 2 つのヘッダが返り、ブラウザが `'none'` で埋め込みを止める。
  - apps/docs-site の ADR-0001: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](../../apps/docs-site/adr/0001-zensical-with-catalog.md)
- Mermaid の図と画像の拡大表示は、実行時に `unpkg.com` から読み込む。SRI は付かず、CSP でスクリプトの読み込み元を絞らない。
  - Zensical のテーマが `https://unpkg.com/mermaid@12/dist/mermaid.min.js` を実行時に読んで Mermaid を描く。
  - `zensical.toml` で `[project.plugins.glightbox]` を有効にしており、実行時に `unpkg.com` の `glightbox@3` から JavaScript と CSS を読む。
  - どちらも受け入れる。サイトに載る文書は public リポジトリの公開文書であり、スクリプトが読めても困る中身が無いため。
  - 受け入れる範囲には、`unpkg.com` のファイルが改ざんされたときに同じ origin で表示を書き換えられることも含む。
  - テーマのバンドルは `pyodide`、`ace-builds`、`resize-observer-polyfill` の `unpkg.com` URL も持つが、この設定で読まれるかと自前配信へ替える設定の有無は未確認。
