---
contentId: fukuemon-dev-architecture
title: fukuemon.dev の技術構成
description: fukuemon.dev の配信の分け方、記事ページの仕組み、記事のデータの形をまとめた記事である。
tags: [アーキテクチャ, Astro, Cloudflare]
status: published
publishedAt: 2027-01-02
order: 1
---

`fukuemon.dev` は、技術記事に出てくるサンプルコードをその場で動かし、実行結果を確認しながら体系的に学べる場所を目指して作りました。

このシリーズでは、サイト自身の設計と実装を順にまとめます。
第 1 回のこの記事ではサイト全体の配信構成と記事ページの仕組みを扱い、第 2 回ではブラウザ内の Linux VM やデータベース（`PGlite`）を組み合わせて、記事の中でサンプルコードを動かすプレイグラウンドの仕組みを掘り下げます。

## このサイトを作った目的

認証のリダイレクトやデータベースの実行計画のように複数の要素が絡む題材では、文章と図を追うだけでは実際の動きや実行結果をつかみにくいことがあります。
かといって、記事を読むたびに認可サーバーやデータベースをローカル環境へ用意するのは手間が大きく、本題に入る前に手が止まりがちです。

また、1 つの主題をいくつかの記事に分けて書くとき、公開日の新しい順で記事が並ぶだけだと、どの順番で読み進めればよいかが分かりにくくなります。

そこで、主題ごとに読む順が分かるシリーズとして記事を並べつつ、記事を読むページの中でそのままコードや SQL を動かして結果を確認できるサイトを作ることにしました。

## 全体の構成図と、4 つの Worker の役割

サイトを組むにあたっては、訪問者のアカウントや、訪問者のコードを動かすバックエンドサーバーを持たないことを前提にしました。
不特定多数の訪問者が書き換えたコードをサーバー側のコンテナで動かそうとすると、隔離、悪用対策、待機コストのどれもが個人で抱えるには重くなりすぎるためです。
サーバー側はファイルと読み取り専用イメージの配信に徹し、コードの実行と編集データの保存はすべてブラウザ内に閉じています。

そのうえで、記事とプレイグラウンドに関わる配信先は、役割ごとに 4 つの Cloudflare Workers とサブドメインに分けています。

下の構成図で見るとおり、左側の Cloudflare に並ぶ 4 つのホストはファイルやイメージの配信だけを受け持ち、Linux VM と `PGlite` の実行は右側のブラウザ内に集約されています。

![記事とプレイグラウンドに関わる 4 つの配信ホストと訪問者のブラウザ内実行の境界を示す構成図](./site-architecture.png)

※ いずれの Worker もデータベース接続や訪問者ごとのセッションを持たず、訪問者のコードの実行と保存はすべてブラウザ内で行われます。

記事とプレイグラウンドを 4 つのサブドメインと Worker に分けたのは、配信方式、保存領域の隔離、レスポンスヘッダの 3 つの境界を揃えるためです。

1 つ目は、**静的配信だけで済む場所と、Worker の処理が要る場所を分けること** です。
サイト本体の `fukuemon.dev`（記事 HTML と埋め込み教材の初期ファイル JSON を配信）と、実行画面の `play.fukuemon.dev` の 2 つは、サーバー側のコードを一切動かしていません。
[Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) でビルド済みのファイルをそのまま返しています。

リクエストのたびに Worker のコードが動くのは、残りの 2 つです。
`runtime-images.fukuemon.dev` は、ブラウザ内 Linux VM のカーネルとディスクイメージを [Cloudflare R2](https://developers.cloudflare.com/r2/) から読み出します。
必要な部分だけを取り出せるよう、`206 Partial Content` の範囲レスポンスとキャッシュ用のヘッダを付けて返しています。
`preview.fukuemon.dev` は、ブラウザ内で動いた Web サーバーの画面を表示するための中継用のページとスクリプトを返し、Service Worker のスコープ外へ出た遷移を元のパスへ戻します。

下の図は、4 つのホストのうち静的ファイルをそのまま返す 2 つと、リクエストごとに Worker のコードが動く 2 つの分担をまとめたものです。

```mermaid
flowchart LR
    browser["訪問者の<br/>ブラウザ"]

    subgraph static["静的配信のみ"]
        web["fukuemon.dev<br/>記事 HTML・<br/>初期 JSON"]
        play["play.fukuemon.dev<br/>実行画面 SPA"]
    end

    subgraph worker["Worker のコードが動作"]
        images["runtime-images<br/>.fukuemon.dev<br/>範囲配信"]
        preview["preview<br/>.fukuemon.dev<br/>中継用のページ・<br/>スクリプト"]
    end

    r2["Cloudflare<br/>R2"]

    browser --> web
    browser --> play
    browser --> images
    browser --> preview
    images --> r2
```

静的配信だけで完結するホストと、リクエストごとの処理を持つホストを Worker 単位で分け、コードと設定の責務が重ならないようにしています。

2 つ目は、**オリジン（origin）によるデータの隔離** です。
ブラウザの IndexedDB や Origin Private File System（OPFS）といった保存領域は、オリジンごとに分かれます。
記事本体の `fukuemon.dev` と実行画面の `play.fukuemon.dev` を分けておくことで、実行環境の権限や保存データをサイト本体から切り離しています。

加えて、訪問者が動かした Web サーバーの画面を表示する `preview.fukuemon.dev` も、`play.fukuemon.dev` とは別のオリジンに分離しています。
プレイグラウンド内の Web サーバーは、任意の HTML と JavaScript を返せるためです。
もしその出力を `play.fukuemon.dev` と同じオリジンでそのまま描画すると、プレビュー内のスクリプトから他の教材の保存データを読み書きできてしまいます。
プレビューだけを別のサブドメインへ逃がすことで、ブラウザ自身の同一オリジンポリシーによって保存領域を守っています。

3 つ目は、**ホスト名ごとのレスポンスヘッダと公開経路の分離** です。
サイト本体の `fukuemon.dev` は、外部サイトからの `iframe` 埋め込みを禁止しています。
一方、`play.fukuemon.dev` は記事ページからの埋め込みだけを `Content-Security-Policy: frame-ancestors` で許可します。
また、`runtime-images.fukuemon.dev` は `play.fukuemon.dev` からの CORS 読み取りだけを許可しています。
`preview.fukuemon.dev` は、すべてのレスポンスに隔離用の `COEP` と `CORP` を返します。
あわせて、各 Worker は「1 アプリ = 1 Worker = 1 カスタムドメイン」に対応させ、標準の `*.workers.dev` URL やプレビュー URL はすべて閉じています。

## 記事ページの表示の仕組み

記事と同じページでコードを動かせるようにする一方で、避けたのは、記事を読むだけの訪問者にまで重いスクリプトや厳しいヘッダ制約を配ることです。

記事ページは [Astro](https://docs.astro.build/en/getting-started/) でビルド時にすべて静的 HTML へ書き出しています。
既製のドキュメントテーマは使わず、記事の変換パイプラインも必要なものだけを薄く組みました。
Markdown の中に書いた Mermaid の図も、ブラウザで描画ライブラリを実行するのではなく、ビルド時に [Pele](https://pele.run/) で静的な SVG へ変換しています。
出力された SVG は CSS 変数を参照するため、JavaScript なしでもライトモードとダークモードの配色にそのまま切り替わります。

オリジン間の隔離（cross-origin isolation）のレスポンスヘッダも、実行環境を使うページだけに限定しています。
第 2 回で扱うブラウザ内 Linux VM は `SharedArrayBuffer` を使うため、埋め込み先の記事ページにも次の 2 つのヘッダを返す必要があります。

- `Cross-Origin-Opener-Policy: same-origin`（COOP）
- `Cross-Origin-Embedder-Policy: require-corp`（COEP）

ただし、COEP をサイト全体に掛けてしまうと、通常の記事に外部サイトの埋め込みや別オリジンの画像を置いたときにブラウザが読み込みを止めてしまいます。
そこでビルドの最終段で出力された HTML を走査し、実行環境の埋め込みを含む記事の URL だけを抜き出してヘッダ設定を書き出す仕組みにしました。

埋め込みを持つ記事に別オリジンの画像などが含まれていた場合は、本番に出す前のビルドで失敗させます。
一方で、トップページや記事一覧、実行環境を持たない通常の記事には COOP も COEP も付かないため、静的サイトとしての自由度を損なわずに済みます。

## 記事のデータの形（ID、シリーズ、関連記事）

個人サイトを長く運用していると、URL の構成を変えたくなったり、フレームワークを乗り換えたくなったりする場面が出てきます。
そのときに記事どうしのリンクが切れたりシリーズの順番がずれたりしないよう、原稿のスキーマと関連の検証は Astro から独立した TypeScript のモデルに切り出しました。

原稿のルールは最小限に絞っています。

```yaml title="article.md"
---
contentId: my-first-article
title: 記事のタイトル
description: 一覧とメタデータに出す要約である。
tags: [アーキテクチャ, Astro]
status: published
publishedAt: 2027-01-01
order: 1
---
```

コンテンツの種別は「記事」の 1 種類だけに統一し、ノートやスクラップのような別種別は作っていません。
各記事にはファイルパスや URL と切り離した不変の `contentId` を付け、シリーズは 1 階層のディレクトリと順序の `order` で表します。

関連記事の指定（`related`）も `contentId` に対する片方向の参照として書き、モデル上では逆向きの関係も導出できるようにしています（画面への関連表示はまだ出していません）。
存在しない ID の参照、シリーズ内の `order` の重複や書き忘れ、双方向からの重複指定があればビルドが失敗するため、記事が増えても参照の不整合が起きない構造です。

## まとめ

`fukuemon.dev` では、サーバー側の機能を増やす代わりに「サーバーで持たないもの」と「オリジンやビルドの境界」を先に決めることで、個人でも保守し続けやすい構成にしました。

公開リポジトリの設計文書には、手順形式の記事や、ブラウザ内で図やスライドを作るツールなども構想として載せています。
ただ、どれも時期では決めず、必要になる条件が実在した段階で足す方針にしています。

サイトや公開リポジトリでは、次の箇所から実際の動きや設計を確認できます。

- ナビゲーションの「プレイグラウンド」から、ブラウザの中だけで動く 5 種類のサンプルを動かす
- ブラウザの開発者ツールで記事ページのレスポンスヘッダやスクリプト量を見て、通常の記事と埋め込み記事の違いを比べる
- 公開リポジトリ [Fukuemon/fukuemon.dev](https://github.com/Fukuemon/fukuemon.dev) の `docs/` で、各オリジンや境界を決めた設計文書と ADR を読む

## 参考

- [Fukuemon/fukuemon.dev](https://github.com/Fukuemon/fukuemon.dev) — GitHub
- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) — Cloudflare Docs
- [Cloudflare R2](https://developers.cloudflare.com/r2/) — Cloudflare Docs
- [Astro Documentation](https://docs.astro.build/en/getting-started/) — Astro
- [Pele](https://pele.run/) — Obsidian
