---
id: site-layout
title: サイトの共通レイアウト
kind: layout
viewports: [desktop, mobile]
---

# site-layout サイトの共通レイアウト

## 概要

サイトの全ページに共通して出すヘッダーである。訪問者が、どのページからもトップ、記事の一覧、プレイグラウンドの一覧へ移るために使う。

## 状態

- initial: 通常表示

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "通常表示"

    === "desktop"

        ![通常表示（desktop）](../_snapshots/site-layout/initial.desktop.marked.png)

    === "mobile"

        ![通常表示（mobile）](../_snapshots/site-layout/initial.mobile.marked.png)

<!-- screens:snapshots:end -->

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | サイトヘッダー | 表示 | `site-header` |
| 1-1 | サイトロゴ | 操作 | `site-header-logo` |
| 1-2 | ヘッダーナビ「記事」 | 操作 | `site-header-nav-articles` |
| 1-3 | ヘッダーナビ「プレイグラウンド」 | 操作 | `site-header-nav-playground` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### サイトヘッダー

#### 概要

全ページ共通のヘッダー領域である。署名のロゴと、カプセル枠に並べた 2 つのナビゲーションリンクを画面上端に配置する。

#### 表示

- 画面幅を問わず、署名のロゴと 2 つのナビゲーションリンクを並べて表示する。
- 縦スクロールが 40px を超えたとき、または JavaScript が無効のとき、背面に 1 枚の透過ガラス帯と下端 1px 罫線を表示する。
- 幅 48rem 未満では、下スクロール時に画面上端の外へ隠し、上スクロールまたは 40px 未満に戻したとき再び表示する。
- ヘッダー内にキーボードフォーカス（`:focus-visible`）があるあいだ、または動きを減らす設定のときは、幅 48rem 未満でも隠さず固定する。
- 幅 48rem 以上では常に画面上端に固定する。
- トップの庭の初回イントロ表示のとき、本文が出るまで非表示にする。
- トップの庭の立体の庭表示のとき、庭の霞の上に重ねて固定表示する。

### サイトロゴ

#### 概要

トップ画面へ移る署名のロゴリンクである。トップ画面では、現在のページを示す `aria-current="page"` を持つ。

#### 操作

- 押したとき、トップの庭（`/`）を開く。
  - 遷移: `top-garden`

### ヘッダーナビ「記事」

#### 概要

カプセル枠の中に並べる記事一覧へのリンクである。  
記事の一覧では `aria-current="page"` を、その配下のページでは `aria-current="true"` を持つ。  
どちらも薄い地と太字で表示する。

#### 操作

- 押したとき、記事一覧（`/articles`）を開く。
  - 遷移: `article-list`

### ヘッダーナビ「プレイグラウンド」

#### 概要

カプセル枠の中に並べるプレイグラウンド一覧へのリンクである。  
プレイグラウンドの一覧では `aria-current="page"` を、その配下のページでは `aria-current="true"` を持つ。  
どちらも薄い地と太字で表示する。

#### 操作

- 押したとき、プレイグラウンド一覧（`/playground`）を開く。
  - 遷移: `playground-list`
