---
type: context
title: レスポンスヘッダ
description: 5 つの Worker のレスポンスヘッダとリダイレクト設定、cross-origin isolation、CSP、Mermaid と glightbox の unpkg 読み込み方針
status: stable
governs:
  - apps/web/public/_headers
  - apps/playground/public/_headers
  - apps/playground/public/_redirects
  - apps/docs-site/public/_headers
  - apps/docs-site/public/_redirects
  - apps/runtime-images/src/cors.ts
  - apps/runtime-images/src/route.ts
  - apps/preview/src/worker/handler.ts
  - apps/preview/src/client/sw.ts
  - apps/web/astro.config.ts
  - apps/web/src/shared/origins.ts
  - apps/web/src/shared/build-origins.ts
  - apps/web/src/shared/playground-origin.ts
  - apps/playground/deploy-origins.ts
  - apps/playground/src/shared/lib/origin.ts
  - apps/playground/src/shared/lib/site-origin.ts
  - apps/playground/src/shared/lib/runtime-origins.ts
  - zensical.toml
verified_commit: 2e832180
---

# レスポンスヘッダ

基盤と運用の全体方針は [基盤と運用](../operations.md) にある。  
レスポンスヘッダは、Worker ごとに配信物の `_headers` に書く。

| Worker             | ホスト名            | `_headers`                        |
| ------------------ | ------------------- | --------------------------------- |
| サイト             | `fukuemon.dev`      | `apps/web/public/_headers`        |
| プレイグラウンド   | `play.fukuemon.dev` | `apps/playground/public/_headers` |
| ドキュメントサイト | `docs.fukuemon.dev` | `apps/docs-site/public/_headers`  |

## runtime-images.fukuemon.dev

イメージの Worker は `_headers` を持たず、Worker のコード（`apps/runtime-images/src/`）が R2 のオブジェクトごとにヘッダを返す。  
返すパスとヘッダの一覧は [apps/runtime-images/README.md](../../apps/runtime-images/README.md) にある。

- イメージとソースの控えの tar は `Cache-Control: public, max-age=31536000, immutable` で返す。
- `node/<material-id>.json`、`NOTICE.md`、`sbom.json` は `Cache-Control: no-cache` で返す。
- `.erofs` には `Content-Encoding` を付けない。カーネルだけ `Content-Encoding: br` を付ける。
- `Access-Control-Allow-Origin` は、`Origin` が環境変数 `ALLOWED_ORIGIN` と完全に一致したときだけ返す。`Vary: Origin` は常に返す。
  - `prod` は `https://play.fukuemon.dev`、`dev` は `https://dev-play.fukuemon.dev`。
- エッジのキャッシュと圧縮、R2 を挟んだときのヘッダが、実際の Cloudflare で README の想定どおりになるかは未確認。

## preview.fukuemon.dev

プレビューの Worker は `_headers` を持たず、Worker のコード（`apps/preview/src/worker/`）がヘッダを返す。  
返すパスは [apps/preview/README.md](../../apps/preview/README.md) にある。

- 全てのレスポンスに、次のヘッダを返す。
  - `Cross-Origin-Embedder-Policy: require-corp`
  - `Cross-Origin-Resource-Policy: cross-origin`
  - `X-Content-Type-Options: nosniff`
- Service Worker が作るレスポンスにも、COEP と CORP を付ける。
- 中継ページ（`/__relay/<port>`）には `Referrer-Policy: same-origin` と `Content-Security-Policy: frame-ancestors` を返す。
  - `prod` は `https://play.fukuemon.dev https://fukuemon.dev`、`dev` は `https://dev-play.fukuemon.dev https://dev.fukuemon.dev`。
  - 値は `wrangler.jsonc` の `vars.TOOL_ORIGIN` と `vars.SITE_ORIGIN` が持つ。中継ページがメッセージを受けるのは `TOOL_ORIGIN` だけ。
- Service Worker のレスポンスと、`Referer` でポートが決まらない iframe の遷移に返す HTML には、`'self'` を追加した `frame-ancestors` を返す。
  - Service Worker のレスポンスの CSP は、ゲストの `Content-Security-Policy` を残して追加する。
  - Service Worker は、`iframe` 以外の遷移（タブで開く遷移のほか、`<object>`、`<embed>`、`<frame>` の文書）を 403 にする。

## 環境ごとの origin

`dev` のビルドだけ、ビルド時の環境変数で origin を替える。  
未指定のビルドは `prod` と同じ出力になり、`dev` の origin と `noindex` は入らない。

| 場所                                                   | `prod`                                | `dev` のビルドの値                        | 切り替えの仕組み                                                              |
| ------------------------------------------------------ | ------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------- |
| サイトの `site`（canonical、RSS、OG）                  | `https://fukuemon.dev`                | `https://dev.fukuemon.dev`                | `astro.config.ts` が `PUBLIC_SITE_ORIGIN` を読む                              |
| 記事の埋め込みとプレイグラウンド一覧の origin          | `https://play.fukuemon.dev`           | `https://dev-play.fukuemon.dev`           | `PUBLIC_PLAYGROUND_ORIGIN`（`playground-origin.ts` と `rehypePlayground`）    |
| サイトの `_headers` の CORS                            | `https://play.fukuemon.dev`           | `https://dev-play.fukuemon.dev`           | ビルドの最後に出力の `_headers` を置き換える                                  |
| サイトの外部リンク判定（`site.css`）                   | `https://fukuemon.dev`                | `https://dev.fukuemon.dev`                | Vite のプラグインが CSS の読み込み時に置き換える                              |
| プレイグラウンドの `_headers` の `frame-ancestors`     | `https://fukuemon.dev`                | `https://dev.fukuemon.dev`                | ビルドの最後に出力の `_headers` を置き換える                                  |
| プレイグラウンドの `_redirects` の `/` の遷移先        | `https://fukuemon.dev/playground`     | `https://dev.fukuemon.dev/playground`     | ビルドの最後に出力の `_redirects` を置き換える                                |
| プレイグラウンドの `SITE_ORIGIN`（JSON と一覧）        | `https://fukuemon.dev`                | `https://dev.fukuemon.dev`                | `VITE_SITE_ORIGIN`。`VITE_DEPLOY_TARGET=dev` のビルドと開発サーバーだけが読む |
| プレイグラウンドの `RUNTIME_IMAGES_ORIGIN`（イメージ） | `https://runtime-images.fukuemon.dev` | `https://dev-runtime-images.fukuemon.dev` | `VITE_RUNTIME_IMAGES_ORIGIN`。読むビルドは `VITE_SITE_ORIGIN` と同じ          |
| プレイグラウンドの `PREVIEW_ORIGIN`（プレビュー）      | `https://preview.fukuemon.dev`        | `https://dev-preview.fukuemon.dev`        | `VITE_PREVIEW_ORIGIN`。読むビルドは `VITE_SITE_ORIGIN` と同じ                 |

- `public/_headers` と `public/_redirects` は `prod` の値で書く。`dev` のビルドは、出力の `dist/` の値を置き換える。置き換える対象が無いと、ビルドは失敗する。
- プレイグラウンドの `VITE_SITE_ORIGIN` は、`VITE_DEPLOY_TARGET=dev` でも開発サーバーでもないビルドでは読まない。本番のビルドにローカル環境の値が入らないようにするため。
- `dev` の `noindex` は、deploy workflow が出力の `_headers` に追加する。

## fukuemon.dev

- cross-origin isolation のヘッダは、isolation を求める実行環境を埋め込む記事の URL にだけ返す。`fukuemon.dev` の全体には返さない。
  - 全体に返すと、CORP を返さない第三者のリソースが一律にブロックされる。
  - `apps/web` のビルドが出力 HTML から Node 実行環境を埋め込むページを集め、`COOP: same-origin` と `COEP: require-corp` の規則を出力 `_headers` の末尾へ追加する。`apps/web/public/_headers` には書かない。
  - ビルドは末尾のスラッシュがある URL と無い URL の両方に規則を追加する。
  - ADR: [cross-origin-isolation-scope](../../docs/adr/cross-origin-isolation-scope.md)
- `/playground-projects/*` には `Access-Control-Allow-Origin: https://play.fukuemon.dev` を返す。
  - `play.fukuemon.dev` のツールページがプロジェクト JSON を読むため。
  - `dev` のビルドは `https://dev-play.fukuemon.dev` を返す。
  - ADR: [playground-projects-as-json](../../docs/adr/playground-projects-as-json.md)
- HTML に `Cache-Control` を書かない。Workers Static Assets のデフォルト値に任せる。
- `/_astro/*` には `immutable` を書く。ファイル名にハッシュが入るため。
- 全パスに `X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Permissions-Policy`、HSTS（`includeSubDomains` 付き）を返す。CSP は `frame-ancestors 'self'` とする。
  - HTTP で公開するサブドメインが必要なときは HSTS から `includeSubDomains` を外す。

## play.fukuemon.dev

- cross-origin isolation のヘッダ（`COOP: same-origin`・`COEP: require-corp`・`CORP: cross-origin`）はコード実行環境のパス（`/code/*`）にだけ返す。
  - ほかのパスに返すと、別の origin のページを iframe で埋め込むツールが動かない。
  - ADR: [cross-origin-isolation-scope](../../docs/adr/cross-origin-isolation-scope.md)
- DB の Web Worker のスクリプト（`/assets/pglite-worker-*`）には `Cross-Origin-Embedder-Policy: require-corp` だけを返す。`/code/*` のページは COEP を返さない Web Worker のスクリプトを読まないため。
- すべてのパスに `fukuemon.dev` と同じ `X-Content-Type-Options`、`Referrer-Policy`、`Strict-Transport-Security` を返す。
  - `Strict-Transport-Security` は `play.fukuemon.dev` を直接開いた訪問者にも届くように返す。apex の `includeSubDomains` は先に `fukuemon.dev` を開いた訪問者にしか届かない。
- すべてのパスに `Content-Security-Policy: frame-ancestors 'self' https://fukuemon.dev` を返す（`dev` のビルドは `https://dev.fukuemon.dev`）。ほかのサイトがツールページを iframe で埋め込めないようにするため。
  - `fukuemon.dev` と同じ `frame-ancestors 'self'` だけにすると、記事の iframe 埋め込みが動かない。
  - ローカル環境の記事からは、本番の `play.fukuemon.dev` を埋め込めない。
- ツールページはプロジェクト JSON を `https://fukuemon.dev/playground-projects/` から読む。
  - 記事から開く流れをローカル環境で確認するときは、2 つのアプリを `wrangler dev` で配信し、Playwright の `context.route` で両 origin をローカル環境へ転送する。CORS と `frame-ancestors` が本番と同じ origin で働く。
  - JSON を読む origin は、環境変数 `VITE_SITE_ORIGIN` で替えられる。読むのは `apps/playground` の開発サーバー（`vp dev`）と `VITE_DEPLOY_TARGET=dev` のビルドだけで、本番ビルドは読まない。
- `/` は `apps/playground/public/_redirects` で `https://fukuemon.dev/playground` へリダイレクトする。
  - `dev` のビルドは `https://dev.fukuemon.dev/playground` へリダイレクトする。

## docs.fukuemon.dev

- すべてのパスに `X-Robots-Tag: noindex` と、`fukuemon.dev` と同じ `X-Content-Type-Options`、`Referrer-Policy`、`Strict-Transport-Security` を返す。
  - noindex はドキュメントサイトを検索結果に載せないために返す。理由は [ドキュメントサイトの Design Doc の Constraints](../../apps/docs-site/DesignDoc.md#constraints) にある。
- カタログ（`/catalog/*`）以外のパスには `Content-Security-Policy: frame-ancestors 'none'` を返す。埋め込みを許可するページは無いため、自 origin にも埋め込ませない。
  - 画面仕様書の 3 ペインビューアー（`/screens/`）にも `'none'` を返す。ビューアーは画像をページ内に描画し、iframe として埋め込まれることがないため。
- カタログには `Content-Security-Policy: frame-ancestors 'self'` を返す。カタログが `iframe.html` を iframe で埋め込むため。
  - `/*` のヘッダを `! Content-Security-Policy` で外してから追加する。外さないと 2 つのヘッダが返り、ブラウザが `'none'` で埋め込みを止める。
  - apps/docs-site の ADR: [zensical-with-catalog](../../apps/docs-site/adr/zensical-with-catalog.md)
- Mermaid の図と画像の拡大表示は、実行時に `unpkg.com` から読み込む。SRI は付かず、CSP でスクリプトの読み込み元を絞らない。
  - Zensical のテーマが `https://unpkg.com/mermaid@12/dist/mermaid.min.js` を実行時に読んで Mermaid を描く。
  - `zensical.toml` で `[project.plugins.glightbox]` を有効にしており、実行時に `unpkg.com` の `glightbox@3` から JavaScript と CSS を読む。
  - どちらも受け入れる。サイトに載る文書は public リポジトリの公開文書であり、スクリプトが読めても困る中身が無いため。
  - 受け入れる範囲には、`unpkg.com` のファイルが改ざんされたときに同じ origin で表示を書き換えられることも含む。
  - テーマのバンドルは `pyodide`、`ace-builds`、`resize-observer-polyfill` の `unpkg.com` URL も持つが、この設定で読まれるかと自前配信へ替える設定の有無は未確認。
- `/favicon.ico` には `apps/docs-site/public/_redirects` で `/images/favicon.svg` を 200 で返す。
  - 画面仕様書のビューアーがアイコンを指定しないため。
