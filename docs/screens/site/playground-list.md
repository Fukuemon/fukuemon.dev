---
id: playground-list
title: プレイグラウンド一覧
kind: screen
url: /playground
roles: [訪問者]
viewports: [desktop, mobile]
---

# playground-list プレイグラウンド一覧

## 概要

訪問者がブラウザ上で動作するコード実行環境のサンプルから目的のサンプルを選び、プレイグラウンドの実行画面へ進むための一覧画面である。薄墨の背景の上に、各サンプルの名前・1 文の説明・使用技術名を載せたカードを並べる。

## 状態

- initial: 初期表示（サンプル一覧を表示している状態）
- mobile-menu: モバイルメニュー展開（幅 48rem 未満でヘッダーのメニューを開いている状態）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "初期表示"

    === "desktop"

        ![初期表示（desktop）](../_snapshots/playground-list/initial.desktop.png)

    === "mobile"

        ![初期表示（mobile）](../_snapshots/playground-list/initial.mobile.png)

=== "モバイルメニュー展開"

    === "desktop"

        未撮影

    === "mobile"

        ![モバイルメニュー展開（mobile）](../_snapshots/playground-list/mobile-menu.mobile.png)

<!-- screens:snapshots:end -->

## 画面表示時

- 全ページ共通の描画前スクリプトが `localStorage` からアニメーション（`fd-motion`）を読み取り、`html` 要素の `data-motion` 属性へ反映する。
  - `data-motion` が `on` のとき、薄墨の背景の霞を CSS アニメーションで動かす。
  - `data-motion` が `off` または JavaScript が無効のとき、薄墨の背景を静止した状態で表示する。
- 状態 `initial` を表示する。

## 構成要素

<!-- 手書きの表。対応表に elements がある画面で生成に切り替えるときは、rules.md の「構成要素の表」の印に替える -->

| 構成要素                             | 種別 | 要素 ID（data-testid）          |
| ------------------------------------ | ---- | ------------------------------- |
| サイトヘッダー                       | 表示 | `site-header`                   |
| サイトロゴ                           | 操作 | `site-header-logo`              |
| ヘッダーナビ「記事」                 | 操作 | `site-header-nav-articles`      |
| ヘッダーナビ「プレイグラウンド」     | 操作 | `site-header-nav-playground`    |
| モバイルメニューボタン               | 操作 | `site-header-menu`              |
| モバイルメニュー「記事」             | 操作 | `site-header-drawer-articles`   |
| モバイルメニュー「プレイグラウンド」 | 操作 | `site-header-drawer-playground` |
| 薄墨の背景                           | 表示 | `ink-background`                |
| 画面見出し                           | 表示 | `playground-list-title`         |
| サンプル一覧                         | 表示 | `playground-list-samples`       |
| サンプルカード                       | 操作 | `playground-list-sample-{id}`   |

## 構成要素の詳細

### サイトヘッダー

#### 概要

全ページ共通のヘッダー領域である。署名のロゴとナビゲーションを並べる。

### サイトロゴ

#### 概要

トップ画面へ戻る署名のロゴリンクである。

#### 操作

- 押したとき、トップの庭を開く。
  - 遷移: `top-garden`

### ヘッダーナビ「記事」

#### 概要

記事一覧へ移動するデスクトップ向けナビゲーションリンクである。

#### 表示

- 幅 48rem 以上のときだけ表示する。

#### 操作

- 押したとき、記事一覧（`/articles`）を開く。
  - 遷移: `article-list`

### ヘッダーナビ「プレイグラウンド」

#### 概要

プレイグラウンド一覧を指すデスクトップ向けナビゲーションリンクである。現在のページを示す `aria-current="page"` を持つ。

#### 表示

- 幅 48rem 以上のときだけ表示する。

#### 操作

- 押したとき、プレイグラウンド一覧（`/playground`）を開く。

### モバイルメニューボタン

#### 概要

幅 48rem 未満でナビゲーション項目を開閉する `<details>` の開閉ボタンである。JavaScript が無効でも開閉できる。

#### 表示

- 幅 48rem 未満のときだけ表示する。

#### 操作

- 閉じているときに押したとき、メニューを開いて状態 `mobile-menu` を表示する。
  - 状態 `mobile-menu` を表示する
- 開いているときに押したとき、メニューを閉じて状態 `initial` を表示する。
  - 状態 `initial` を表示する
- メニューが開いているときに Esc キーを押したとき、メニューを閉じて状態 `initial` を表示し、モバイルメニューボタンへフォーカスを戻す。
  - 状態 `initial` を表示する
- メニューが開いているときにメニューの外を押したとき、メニューを閉じて状態 `initial` を表示する。
  - 状態 `initial` を表示する
- メニューが開いたままブラウザの履歴からページが復元されたとき、メニューを閉じて状態 `initial` を表示する。
  - 状態 `initial` を表示する

### モバイルメニュー「記事」

#### 概要

モバイルメニュー内に並べる記事一覧へのリンクである。

#### 表示

- モバイルメニュー展開のときだけ表示する。

#### 操作

- 押したとき、記事一覧（`/articles`）を開く。
  - 遷移: `article-list`

### モバイルメニュー「プレイグラウンド」

#### 概要

モバイルメニュー内に並べるプレイグラウンド一覧へのリンクである。現在のページを示す `aria-current="page"` を持つ。

#### 表示

- モバイルメニュー展開のときだけ表示する。

#### 操作

- 押したとき、プレイグラウンド一覧（`/playground`）を開く。

### 薄墨の背景

#### 概要

画面全体に薄墨の絵と霞を敷く装飾要素である。

#### 表示

- ハイコントラスト（`forced-colors: active`）が無効のときだけ表示する。

### 画面見出し

#### 概要

画面の主見出し「プレイグラウンド」（`<h1>`）である。

### サンプル一覧

#### 概要

サンプルカードを並べる一覧コンテナである。幅 48rem 未満では 1 列、幅 48rem 以上では 2 列のグリッドで表示する。

### サンプルカード

#### 概要

コード実行環境のサンプルを表す `LinkCard` である。サンプル名、1 文の説明、使用技術名を文字のみで表示し、カード全体が 1 つのリンクになる。サンプルは「React（Vite）」「React と Hono」「Hono」「Node の HTTP サーバー」「PostgreSQL」の 5 件である。

#### 操作

- 押したとき、`project` クエリを付けず `runtimes` と `sample` クエリを付けた URL でプレイグラウンドのコード実行画面を同じタブで開く。
  - 遷移: `playground-code`
