---
id: playground-licenses
title: ライセンス
kind: screen
url: /licenses
roles: [訪問者]
viewports: [desktop, mobile]
layout: none
---

# playground-licenses ライセンス

## 概要

訪問者が、ブラウザ内の Node の実行環境で配布するイメージについて、含まれる部品のライセンスとソースの入手先を確認する画面。  
コードの実行環境の画面から新しいタブで開く。  
URL の search params の `material` で教材を選び、指定が無いときは教材の一覧を出す。

## 状態

- initial: 表示（教材を指定して、ライセンスとソースのリンクを表示している状態）
- list: 一覧（教材の指定が無く、サンプルの一覧を表示している状態）
- loading: 読み込み中（教材の情報を読み込んでいる状態）
- not-found: 見つからない（教材の指定が形に合わないか、教材の情報が無い状態）
- load-failed: 読み込み失敗（教材の情報の取得に失敗したか、内容が正しくない状態）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "表示"

    未撮影

=== "一覧"

    未撮影

=== "読み込み中"

    未撮影

=== "見つからない"

    未撮影

=== "読み込み失敗"

    未撮影

<!-- screens:snapshots:end -->

## 画面表示時

- どの画面幅でも上部に共通のヘッダー（署名のロゴ、「記事」「プレイグラウンド」のナビ、明るさの切り替えボタン）を表示する。
- サイトへのリンクには選んだ明るさを `theme` パラメータで付ける。
- URL に `theme`（`auto`、`light`、`dark`）があるときは、保存した値より優先して使い、その値を保存する。  
  保存できたときは、ほかの引数と `#` の後を残したまま、履歴を増やさずに URL から `theme` を除く。
  - 保存できない端末では URL の `theme` を消さずに残し、その値を使う。
- URL に `theme` が無いときは、保存した値を使う。
- 使う値が `light` か `dark` のときはその明るさで表示し、`auto` のときと、URL にも保存した値にも無いときは、端末の設定に従う。
- ハイコントラストの設定（`forced-colors: active`）のときは、使う値にかかわらず、画面の色を端末の設定に任せる。  
  URL の `theme` の保存は、このときも行う。
- `material` が無いときは、状態 `list` を表示し、何も取得しない。
- `material` が教材の ID の形に合わないときは、何も取得せず、値を画面に出さずに、状態 `not-found` を表示する。
- `material` が形に合うときは、状態 `loading` を表示し、教材の情報の JSON（イメージを配布する origin の `/images/node/<教材の ID>.json`）を取得する。
  - 取得できて内容が正しいときは、状態 `initial` を表示する。
  - 404 のときは、状態 `not-found` を表示する。
  - そのほかの失敗と、内容が正しくないときは、状態 `load-failed` を表示する。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | ページ見出し | 表示 | `playground-licenses-heading` |
| 2 | 「OS の NOTICE.md」リンク | 操作 | `playground-licenses-os-notice` |
| 3 | 「OS の sbom.json」リンク | 操作 | `playground-licenses-os-sbom` |
| 4 | 「node_modules の NOTICE.md」リンク | 操作 | `playground-licenses-nm-notice` |
| 5 | 「node_modules の sbom.json」リンク | 操作 | `playground-licenses-nm-sbom` |
| 6 | 「カーネルの NOTICE.md」リンク | 操作 | `playground-licenses-kernel-notice` |
| 7 | 「カーネルの sbom.json」リンク | 操作 | `playground-licenses-kernel-sbom` |
| 8 | 「unkernel のソース」リンク | 操作 | `playground-licenses-unkernel-source` |
| 9 | 「Alpine のソース」リンク | 操作 | `playground-licenses-alpine-source` |
| 10 | 「React（Vite）」のライセンスのリンク | 操作 | `playground-licenses-sample-react-vite` |
| 11 | 「React と Hono」のライセンスのリンク | 操作 | `playground-licenses-sample-react-hono` |
| 12 | 「Hono」のライセンスのリンク | 操作 | `playground-licenses-sample-hono` |
| 13 | 「Node の HTTP サーバー」のライセンスのリンク | 操作 | `playground-licenses-sample-node-http` |
| 14 | 「サンプルのライセンスの一覧」リンク | 操作 | `playground-licenses-samples` |
| 15 | 「プレイグラウンドの一覧」リンク | 操作 | `playground-licenses-list` |
| 16 | 見つからない旨の案内 | 表示 | `playground-licenses-not-found` |
| 17 | 読み込み失敗の案内 | 表示 | `playground-licenses-load-failed` |
| 17-1 | 読み込み失敗の「再読み込み」ボタン | 操作 | `playground-licenses-retry` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### 「OS の NOTICE.md」リンク

#### 表示

- 状態 `initial` のときだけ表示する。

#### 操作

- 押したとき、OS のイメージの著作権表示とライセンスの文書を新しいタブで開く。

### 「OS の sbom.json」リンク

#### 表示

- 状態 `initial` のときだけ表示する。

#### 操作

- 押したとき、OS のイメージの部品の一覧を新しいタブで開く。

### 「node_modules の NOTICE.md」リンク

#### 表示

- 状態 `initial` のときだけ表示する。

#### 操作

- 押したとき、教材の依存の著作権表示とライセンスの文書を新しいタブで開く。

### 「node_modules の sbom.json」リンク

#### 表示

- 状態 `initial` のときだけ表示する。

#### 操作

- 押したとき、教材の依存の部品の一覧を新しいタブで開く。

### 「カーネルの NOTICE.md」リンク

#### 表示

- 状態 `initial` のときだけ表示する。

#### 操作

- 押したとき、カーネルの著作権表示とライセンスの文書を新しいタブで開く。

### 「カーネルの sbom.json」リンク

#### 表示

- 状態 `initial` のときだけ表示する。

#### 操作

- 押したとき、カーネルの部品の一覧を新しいタブで開く。

### 「unkernel のソース」リンク

#### 表示

- 状態 `initial` のときだけ表示する。

#### 操作

- 押したとき、使っているバージョンの unkernel のソースを新しいタブで開く。

### 「Alpine のソース」リンク

#### 表示

- 状態 `initial` と `list` のときに表示する。

#### 操作

- 押したとき、Alpine のパッケージのソースの場所を新しいタブで開く。

### 「React（Vite）」のライセンスのリンク

#### 表示

- 状態 `list` のときだけ表示する。

#### 操作

- 押したとき、React（Vite）のサンプルのライセンスを表示する。
  - 遷移: `playground-licenses`

### 「React と Hono」のライセンスのリンク

#### 表示

- 状態 `list` のときだけ表示する。

#### 操作

- 押したとき、React と Hono のサンプルのライセンスを表示する。
  - 遷移: `playground-licenses`

### 「Hono」のライセンスのリンク

#### 表示

- 状態 `list` のときだけ表示する。

#### 操作

- 押したとき、Hono のサンプルのライセンスを表示する。
  - 遷移: `playground-licenses`

### 「Node の HTTP サーバー」のライセンスのリンク

#### 表示

- 状態 `list` のときだけ表示する。

#### 操作

- 押したとき、Node の HTTP サーバーのサンプルのライセンスを表示する。
  - 遷移: `playground-licenses`

### 「サンプルのライセンスの一覧」リンク

#### 表示

- 状態 `initial`、`not-found`、`load-failed` のときに表示する。

#### 操作

- 押したとき、サンプルの一覧を表示する。
  - 遷移: `playground-licenses`

### 「プレイグラウンドの一覧」リンク

#### 表示

- 状態 `loading` のとき以外は表示する。

#### 操作

- 押したとき、選んだ明るさを `theme` パラメータに付けて `fukuemon.dev` のプレイグラウンドの一覧を開く。

### 見つからない旨の案内

#### 表示

- 状態 `not-found` のときだけ表示する。

### 読み込み失敗の案内

#### 表示

- 状態 `load-failed` のときだけ表示する。

### 読み込み失敗の「再読み込み」ボタン

#### 表示

- 状態 `load-failed` のときだけ表示する。

#### 操作

- 押したとき、ページを読み込み直す。
