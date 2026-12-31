---
id: not-found
title: 404 エラー画面
kind: screen
url: /404
roles: [訪問者]
viewports: [desktop, mobile]
---

# not-found 404 エラー画面

## 概要

存在しない URL へアクセスした訪問者にページが存在しないことを伝え、サイト内の主要ページへ案内するエラー画面。  
検索エンジンへの登録を防ぐため `noindex` を出力し、`canonical` は出力しない。

## 状態

- initial: 初期表示（存在しないパスへアクセスしたときに表示する状態）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "初期表示"

    === "desktop"

        ![初期表示（desktop）](../_snapshots/not-found/initial.desktop.marked.png)

    === "mobile"

        ![初期表示（mobile）](../_snapshots/not-found/initial.mobile.marked.png)

<!-- screens:snapshots:end -->

## 画面表示時

- 存在しないパスへのアクセスに対し、案内文とサイト内の主要ページへのリンクを並べた状態 `initial` を表示する。
- 画面幅が 48rem 未満のとき、下のバー（[site-layout サイトの共通レイアウト](site-layout.md)）を表示し、「記事」と「プレイグラウンド」のどちらにも現在地を示す目印を付けない。
- 背景に薄墨の絵を表示しない。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
共通レイアウト（サイトヘッダー、下のバー）は [site-layout サイトの共通レイアウト](site-layout.md) に書き、この表から省く。

| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | 画面見出し | 表示 | `not-found-heading` |
| 2 | 案内メッセージ | 表示 | `not-found-message` |
| 3 | 「記事の一覧へ」リンク | 操作 | `not-found-articles` |
| 4 | 「トップへ戻る」リンク | 操作 | `not-found-top` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### 画面見出し

#### 概要

ページが存在しないことを示す見出し（`h1`）として `ページが見つかりません` を表示する要素。

### 案内メッセージ

#### 概要

ページが移動または削除されたことを伝える本文として `お探しのページは、移動したか削除されました。` を表示する要素。

### 「記事の一覧へ」リンク

#### 概要

記事の一覧画面へ移動する単独リンク。

#### 操作

- 押したとき、記事の一覧画面へ移動する。
  - 遷移: `article-list`

### 「トップへ戻る」リンク

#### 概要

サイトのトップページ（`/`）へ移動する単独リンク。

#### 操作

- 押したとき、トップページへ移動する。
  - 遷移: `top-garden`
