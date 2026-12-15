---
id: not-found
title: ページが見つかりません
kind: screen
url: /404
roles: [訪問者]
viewports: [desktop, mobile]
---

# not-found ページが見つかりません

## 概要

存在しない URL へアクセスした訪問者にページが存在しないことを伝え、サイト内の主要ページへ案内するエラー画面。  
検索エンジンへの登録を防ぐため `noindex` を出力し、`canonical` は出力しない。

## 状態

- initial: 初期表示（存在しないパスへアクセスしたときに表示する状態）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "初期表示"

    === "desktop"

        ![初期表示（desktop）](../_snapshots/not-found/initial.desktop.png)

    === "mobile"

        ![初期表示（mobile）](../_snapshots/not-found/initial.mobile.png)

<!-- screens:snapshots:end -->

## 画面表示時

- 存在しないパスへのアクセスに対し、案内文とサイト内の主要ページへのリンクを並べた状態 `initial` を表示する。

## 構成要素

<!-- 手書きの表。対応表に elements がある画面で生成に切り替えるときは、rules.md の「構成要素の表」の印に替える -->

| 構成要素               | 種別 | 要素 ID（data-testid） |
| ---------------------- | ---- | ---------------------- |
| 画面見出し             | 表示 | `not-found-heading`    |
| 案内メッセージ         | 表示 | `not-found-message`    |
| 「記事の一覧へ」リンク | 操作 | `not-found-articles`   |
| 「トップへ戻る」リンク | 操作 | `not-found-top`        |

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
