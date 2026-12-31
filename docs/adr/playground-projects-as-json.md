# 記事の埋め込みの初期ファイルと設定を apps/web のビルドが JSON にし、プレイグラウンドが埋め込みの ID で読む

## 決定

- 運営者は埋め込みプロジェクトを記事の隣の `playground/<埋め込みの名前>/` に置き、設定を `playground.json` に書く。
- `apps/web` のビルドが埋め込みプロジェクトごとに 1 つの JSON を生成し、`fukuemon.dev` は JSON のパスに `play.fukuemon.dev` を許可する CORS ヘッダを返す。
- プレイグラウンドは埋め込み ID だけを受け取り、JSON の URL を組み立てて読み込む。
- JSON と設定の型および schema は `@fukuemon/playground-project` に置く。

## 理由（Why）

- 他人が自分のファイルを読み込ませる URL を作れない。
- JSON を書き出す `apps/web` と読み込む `apps/playground` が同じ形式を使う。
- 記事の iframe とトップレベルで開いたページが、同じ URL で同じプロジェクトを開ける。

## 捨てた案とトレードオフ

- **不採用案**: iframe の URL に JSON の URL を指定する案と、初期ファイルを URL のフラグメントに指定する案は、他人が用意したファイルを読み込ませる URL を作れるため採用しない。
- **不採用案**: `apps/playground` のビルドが記事の初期ファイルを読み込む案は、記事を修正するたびにプレイグラウンドも deploy することになるため採用しない。
- **不採用案**: 記事ページから `postMessage` で渡す案は、トップレベルで開いたページが初期ファイルを受け取れないため採用しない。
- **不採用案**: `apps/playground` が `@fukuemon/content-model` に依存する案は、記事とシリーズの schema にも依存することになるため採用しない。
- **受け入れた制約**: プレイグラウンドが `fukuemon.dev` の JSON のパスを組み立てるため、パスを変更するときは 2 つのアプリを修正する。

## 見直す条件

- URL での共有のように、他人が用意したファイルを読み込む機能を追加するとき。

## 関連

- [プレイグラウンドのプロジェクト](../../packages/playground-project/DesignDoc.md)
- [プレイグラウンド](../../apps/playground/DesignDoc.md)
- [サイト（apps/web）](../../apps/web/DesignDoc.md)
- [playground-origin-boundary](playground-origin-boundary.md)
- [cross-origin-isolation-scope](cross-origin-isolation-scope.md)
