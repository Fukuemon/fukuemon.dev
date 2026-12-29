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

訪問者がブラウザ上で動作するコード実行環境のサンプルから目的のサンプルを選び、プレイグラウンドの実行画面へ進むための一覧画面である。  
見出しの下に説明文を置き、各サンプルの名前、題の右に添えた使用技術名、1 文の説明を載せたカードを並べる。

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

- 状態 `initial` を表示する。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
共通レイアウト（サイトヘッダー）は [site-layout サイトの共通レイアウト](site-layout.md) に書き、この表から省く。

| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | 画面見出し | 表示 | `playground-list-title` |
| 2 | 分類見出し | 表示 | `playground-list-code-title` |
| 3 | 説明文 | 表示 | `playground-list-lead` |
| 4 | サンプル一覧 | 表示 | `playground-list-samples` |
| 4-1 | サンプル行 | 操作 | `playground-list-sample-{id}` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### 画面見出し

#### 概要

画面の主見出し「プレイグラウンド」（`<h1>`）である。

### 説明文

#### 概要

画面見出しの下に「ブラウザの中でコードを書いて動かせます。」を表示する説明文である。

#### 表示

- JavaScript が無効のときは、説明文の下に「コードを書き換えて動かすには、JavaScript が必要です。」を表示する。

### サンプル一覧

#### 概要

サンプルカードを並べる一覧コンテナである。  
本文の列は最大 57.25rem（916px）とし、幅 56.25rem 未満では 1 列、幅 56.25rem 以上では 3 列のグリッドで表示する。

### サンプルカード

#### 概要

コード実行環境のサンプルを表す `LinkCard` である。サンプル名、1 文の説明、使用技術名を文字のみで表示し、カード全体が 1 つのリンクになる。サンプルは「React（Vite）」「React と Hono」「Hono」「Node の HTTP サーバー」「PostgreSQL」の 5 件である。

#### 操作

- 押したとき、`project` クエリを付けず `runtimes` と `sample` クエリを付けた URL でプレイグラウンドのコード実行画面を同じタブで開く。
  - 遷移: `playground-code`
