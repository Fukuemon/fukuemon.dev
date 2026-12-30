---
id: article-list
title: 記事の一覧
kind: screen
url: /articles
roles: [訪問者]
viewports: [desktop, mobile]
---

# article-list 記事の一覧

## 概要

訪問者が公開済みの記事を新しい順に探し、記事詳細やシリーズ詳細へ移動するための画面。  
記事はビルド時に静的 HTML として生成され、JavaScript が無効な環境でも一覧の閲覧と遷移が成立する。  
絞り込みやページ分割は持たず、公開済みの全記事を 1 ページに並べる。

## 状態

- initial: 初期表示（公開済みの記事が 1 本以上あるとき）
- empty: 空表示（公開済みの記事が 0 本のとき）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "初期表示"

    === "desktop"

        ![初期表示（desktop）](../_snapshots/article-list/initial.desktop.marked.png)

    === "mobile"

        ![初期表示（mobile）](../_snapshots/article-list/initial.mobile.marked.png)

=== "空表示"

    未撮影

<!-- screens:snapshots:end -->

## 画面表示時

- 公開済みの記事を公開日の降順（同日は URL のコードポイント昇順）で並べる。
- 公開済みの記事が 1 本以上あるとき、状態 `initial` を表示する。
- 公開済みの記事が 0 本のとき、状態 `empty` を表示する。
- 画面幅が 48rem 未満のとき、下のバー（[site-layout サイトの共通レイアウト](../site/site-layout.md)）を表示し、「記事」に `aria-current="page"` と薄い地を付ける。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
共通レイアウト（サイトヘッダー、下のバー）は [site-layout サイトの共通レイアウト](../site/site-layout.md) に書き、この表から省く。

| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | 薄墨の背景 | 表示 | `ink-background` |
| 2 | 画面見出し | 表示 | `article-list-heading` |
| 3 | 空表示の案内 | 表示 | `article-list-empty` |
| 4 | 記事の一覧 | 表示 | `article-list-results` |
| 4-1 | 記事の行 | 表示 | `article-list-row-{contentId}` |
| 4-2 | 記事タイトル | 操作 | `article-list-open-{contentId}` |
| 4-3 | シリーズへの導線 | 操作 | `article-list-series-{contentId}` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### 薄墨の背景

#### 概要

画面全体に薄墨の絵と霞を敷く装飾要素である。

#### 表示

- ハイコントラスト（`forced-colors: active`）が無効のときだけ表示する。

### 画面見出し

#### 概要

一覧ページの見出しとして `記事` を表示する見出し要素。

### 空表示の案内

#### 概要

公開済みの記事が存在しないことを知らせる準備中の案内文。

#### 表示

- 公開済みの記事が 0 本のとき、準備中であることを伝える案内文を表示する。
- 公開済みの記事が 1 本以上あるとき、表示しない。

### 記事の一覧

#### 概要

公開済みの記事を 1 行ずつ縦に並べる一覧領域。

#### 値のソース

ビルド時に読み込んだ公開済みの記事一覧（公開日の降順、同日は URL のコードポイント昇順）。

#### 表示

- 公開済みの記事が 1 本以上あるとき、表示する。
- 公開済みの記事が 0 本のとき、表示しない。

### 記事の行

#### 概要

記事 1 本のタイトル、所属シリーズ、タグ（読点区切り）、公開日（`YYYY-MM-DD`）を 1 行にまとめる要素。

#### 値のソース

記事のメタデータ（`title`、`href`、`tags`、`date`）および所属シリーズのタイトルと URL。

### 記事タイトル

#### 概要

各行の記事タイトルを表示し、記事詳細へ移動するリンク。

#### 操作

- 押したとき、対象の記事の詳細画面へ移動する。
  - 遷移: `article-detail`

### シリーズへの導線

#### 概要

記事が属するシリーズ名を表示し、シリーズ詳細へ移動するリンク。

#### 表示

- 記事がシリーズに属するときだけ表示する。
- 単発記事のとき、表示しない。

#### 操作

- 押したとき、対象のシリーズの詳細画面へ移動する。
  - 遷移: `series-detail`
