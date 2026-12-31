---
id: series-detail
title: シリーズの詳細
kind: screen
url: /series/:series
roles: [訪問者]
viewports: [desktop, mobile]
---

# series-detail シリーズの詳細

## 概要

訪問者がシリーズの概要を読み、シリーズに属する記事を読む順番（`order` の昇順）に一覧して記事詳細へ進むための画面。  
公開済みの記事が 1 本以上あるシリーズだけビルド時に静的ページを生成するため、空の状態は持たない。

## 状態

- initial: 初期表示（シリーズに属する公開済みの記事を 1 本以上表示する状態）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "初期表示"

    === "desktop"

        ![初期表示（desktop）](../_snapshots/series-detail/initial.desktop.marked.png)

    === "mobile"

        ![初期表示（mobile）](../_snapshots/series-detail/initial.mobile.marked.png)

<!-- screens:snapshots:end -->

## 画面表示時

- シリーズに属する公開済みの記事を `order` の昇順に並べ、先頭から連番（`1 本目` から順に）を付けて状態 `initial` を表示する。
- 画面幅が 48rem 未満のとき、下のバー（[site-layout サイトの共通レイアウト](../site/site-layout.md)）を表示し、「記事」と「プレイグラウンド」のどちらにも現在地を示す目印を付けない。
- 薄墨の背景は表示しない。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
共通レイアウト（サイトヘッダー、下のバー）は [site-layout サイトの共通レイアウト](../site/site-layout.md) に書き、この表から省く。

| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | パンくずリスト | 表示 | `series-detail-breadcrumb` |
| 1-1 | 「記事」パンくずリンク | 操作 | `series-detail-breadcrumb-articles` |
| 2 | シリーズタイトル | 表示 | `series-detail-title` |
| 3 | シリーズの説明 | 表示 | `series-detail-description` |
| 4 | シリーズの記事一覧 | 表示 | `series-detail-results` |
| 4-1 | 記事の行 | 表示 | `series-detail-row-{contentId}` |
| 4-2 | 記事タイトル | 操作 | `series-detail-open-{contentId}` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### パンくずリスト

#### 概要

「記事」から現在のシリーズまでの階層を示すナビゲーション領域。  
末尾のシリーズ名は現在ページとしてリンクにせず表示する。

### 「記事」パンくずリンク

#### 概要

パンくずリストの先頭に置き、記事の一覧へ戻るリンク。

#### 操作

- 押したとき、記事の一覧画面へ移動する。
  - 遷移: `article-list`

### シリーズタイトル

#### 概要

シリーズの見出し（`h1`）を表示する要素。

#### 値のソース

シリーズの `index.md` の `title`。

### シリーズの説明

#### 概要

シリーズの内容を説明する導入文を表示する要素。

#### 値のソース

シリーズの `index.md` の `description`。

### シリーズの記事一覧

#### 概要

シリーズに属する公開済みの記事を `order` の昇順に並べる順序付きリスト。

#### 値のソース

ビルド時に `order` の昇順で並べたシリーズの公開済み記事一覧。

### 記事の行

#### 概要

シリーズ内の順番（`N 本目`）、記事タイトル、タグ（読点区切り）、公開日（`YYYY-MM-DD`）を 1 行にまとめる要素。  
シリーズ詳細ページ自身にいるため、行内にシリーズ名は表示しない。

#### 値のソース

記事のメタデータ（`title`、`href`、`tags`、`date`）およびシリーズ内の順番。

### 記事タイトル

#### 概要

各行の記事タイトルを表示し、記事詳細へ移動するリンク。

#### 操作

- 押したとき、対象の記事の詳細画面へ移動する。
  - 遷移: `article-detail`
