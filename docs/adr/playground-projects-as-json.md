# 記事の埋め込みの初期ファイルと設定を apps/web のビルドが JSON にし、プレイグラウンドが埋め込みの ID で読む

## 決定

- 運営者は、埋め込みのプロジェクトを記事の隣の `playground/<埋め込みの名前>/` に置き、設定を `playground.json` に書く。
- `apps/web` のビルドが埋め込みプロジェクトをプロジェクトごとに 1 つの JSON にし、`fukuemon.dev` は JSON のパスに `play.fukuemon.dev` を許す CORS ヘッダを返す。
- プレイグラウンドは埋め込みの ID だけを受け取り、JSON の URL を組み立てて読む。
- JSON と設定の型と schema は、`@fukuemon/playground-project` に置く。

## 理由（Why）

- 他人が自分のファイルを読み込ませる URL を作れない。
- JSON を書く `apps/web` と読む `apps/playground` が、同じ形を使う。
- 記事の iframe とトップレベルで開いたページが、同じ URL で同じプロジェクトを開ける。

## 捨てた案とトレードオフ

- **不採用案:** iframe の URL に JSON の URL を書く案と、初期ファイルを URL のフラグメントに書く案は、他人が用意したファイルを読み込ませる URL を作れるので採らない。
- **不採用案:** `apps/playground` のビルドが記事の初期ファイルを読む案は、記事を直すたびにプレイグラウンドも deploy することになるので採らない。
- **不採用案:** 記事のページから `postMessage` で渡す案は、トップレベルで開いたページが初期ファイルを受け取れないので採らない。
- **不採用案:** `apps/playground` が `@fukuemon/content-model` に依存する案は、記事とシリーズの schema にも依存することになるので採らない。
- **受け入れた制約:** プレイグラウンドが `fukuemon.dev` の JSON のパスを組み立てるので、パスを変えるときは 2 つのアプリを直す。

## 見直す条件

- URL での共有のように、他人が用意したファイルを読み込む機能を足すとき。

## 関連

- [プレイグラウンドのプロジェクト](../../packages/playground-project/DesignDoc.md)
- [プレイグラウンド](../../apps/playground/DesignDoc.md)
- [サイト（apps/web）](../../apps/web/DesignDoc.md)
- [playground-origin-boundary](playground-origin-boundary.md)
- [cross-origin-isolation-scope](cross-origin-isolation-scope.md)
