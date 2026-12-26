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

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "初期表示"

    === "desktop"

        ![初期表示（desktop）](../_snapshots/playground-list/initial.desktop.marked.png)

    === "mobile"

        ![初期表示（mobile）](../_snapshots/playground-list/initial.mobile.marked.png)

<!-- screens:snapshots:end -->

## 画面表示時

- 全ページ共通の描画前スクリプトが `localStorage` からアニメーション（`fd-motion`）を読み取り、`html` 要素の `data-motion` 属性へ反映する。
  - `data-motion` が `on` のとき、薄墨の背景の霞を CSS アニメーションで動かす。
  - `data-motion` が `off` または JavaScript が無効のとき、薄墨の背景を静止した状態で表示する。
- 状態 `initial` を表示する。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
共通レイアウト（サイトヘッダー）は [site-layout サイトの共通レイアウト](site-layout.md) に書き、この表から省く。

| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | 薄墨の背景 | 表示 | `ink-background` |
| 2 | 画面見出し | 表示 | `playground-list-title` |
| 3 | サンプル一覧 | 表示 | `playground-list-samples` |
| 3-1 | サンプルカード | 操作 | `playground-list-sample-{id}` |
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
