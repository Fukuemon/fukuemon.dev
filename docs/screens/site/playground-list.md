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

訪問者がブラウザ上で動作するコード実行環境のサンプルから目的のサンプルを選び、プレイグラウンドの実行画面へ進むための一覧画面。  
「コードを動かす」の見出しの下に説明文を置き、各サンプルの名前、名前の右に添えた使用技術名、1 文の説明を載せた行を並べる。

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
- 背景に薄墨の絵を表示しない。
- 画面幅が 48rem 未満のとき、下のバー（[site-layout サイトの共通レイアウト](site-layout.md)）を表示し、「プレイグラウンド」に `aria-current="page"` と薄い背景を付ける。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
共通レイアウト（サイトヘッダー、下のバー）は [site-layout サイトの共通レイアウト](site-layout.md) に書き、この表から省く。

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

画面の主見出し「プレイグラウンド」（`<h1>`）。

### 分類見出し

#### 概要

「コードを動かす」（`<h2>`）を表示する見出し。  
件数は表示しない。

### 説明文

#### 概要

分類見出しの下に「ブラウザの中でコードを書いて動かせます。」を表示する説明文。

#### 表示

- JavaScript が無効のときは、説明文の下に「コードを書き換えて動かすには、JavaScript が必要です。」を表示する。

### サンプル一覧

#### 概要

サンプル行を並べる一覧コンテナ。  
上端に `border` の 1px の罫を引き、本文の列は最大 57.25rem（916px）とする。  
幅 56.25rem 未満では 1 列、幅 56.25rem 以上では 2 列（列の間は `--app-space-xl`）のグリッドで表示する。

### サンプル行

#### 概要

コード実行環境のサンプルを表す `LinkRow`。  
下に 1px の罫を引いた行で、面、影、角丸は付けない。  
内部リンクの色のサンプル名、何ができるかの 1 文の説明、使用技術名を表示し、行全体が 1 つのリンクになる。  
使用技術名はサンプル名の右に文字だけで示し、1 行に入りきらないときは下に折り返す。  
ブランドのロゴは表示しない。  
ポインタを載せたときは、`@media (hover: hover)` の環境だけでサンプル名に 2px の下線を引く。  
サンプルは「React（Vite）」「React と Hono」「Hono」「Node の HTTP サーバー」「PostgreSQL」の 5 件。

#### 操作

- 押したとき、`project` クエリを付けず `runtimes` と `sample` クエリを付けた URL でプレイグラウンドのコード実行画面を同じタブで開く。
  - 遷移: `playground-code`
- 明るさの切り替えで値を選んでいるとき（「自動」を含む）、押して開く URL に選んだ値を `theme` クエリで付ける。
- 押したとき、開いたコード実行画面は `sample` のサンプルを開き、訪問者のブラウザに保存した内容があれば保存した内容で開く。
