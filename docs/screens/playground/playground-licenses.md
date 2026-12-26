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

訪問者が、ブラウザの中の Node の実行環境で配るイメージの部品のライセンスと、ソースの入手先を確認する画面である。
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

- `material` が無いときは、状態 `list` を表示し、何も取得しない。
- `material` が教材の ID の形に合わないときは、何も取得せず、値を画面に出さずに、状態 `not-found` を表示する。
- `material` が形に合うときは、状態 `loading` を表示し、教材の情報の JSON（イメージを配る origin の `/images/node/<教材の ID>.json`）を取得する。
  - 取得できて内容が正しいときは、状態 `initial` を表示する。
  - 404 のときは、状態 `not-found` を表示する。
  - そのほかの失敗と、内容が正しくないときは、状態 `load-failed` を表示する。

## 構成要素

<!-- 手書きの表。対応表に elements がある画面で生成に切り替えるときは、rules.md の「構成要素の表」の印に替える -->

| 構成要素                                      | 種別 | 要素 ID（data-testid）                  |
| --------------------------------------------- | ---- | --------------------------------------- |
| ページ見出し                                  | 表示 | `playground-licenses-heading`           |
| 「OS の NOTICE.md」リンク                     | 操作 | `playground-licenses-os-notice`         |
| 「OS の sbom.json」リンク                     | 操作 | `playground-licenses-os-sbom`           |
| 「node_modules の NOTICE.md」リンク           | 操作 | `playground-licenses-nm-notice`         |
| 「node_modules の sbom.json」リンク           | 操作 | `playground-licenses-nm-sbom`           |
| 「カーネルの NOTICE.md」リンク                | 操作 | `playground-licenses-kernel-notice`     |
| 「カーネルの sbom.json」リンク                | 操作 | `playground-licenses-kernel-sbom`       |
| 「unkernel のソース」リンク                   | 操作 | `playground-licenses-unkernel-source`   |
| 「Alpine のソース」リンク                     | 操作 | `playground-licenses-alpine-source`     |
| 「React（Vite）」のライセンスのリンク         | 操作 | `playground-licenses-sample-react-vite` |
| 「React と Hono」のライセンスのリンク         | 操作 | `playground-licenses-sample-react-hono` |
| 「Hono」のライセンスのリンク                  | 操作 | `playground-licenses-sample-hono`       |
| 「Node の HTTP サーバー」のライセンスのリンク | 操作 | `playground-licenses-sample-node-http`  |
| 「サンプルのライセンスの一覧」リンク          | 操作 | `playground-licenses-samples`           |
| 「プレイグラウンドの一覧」リンク              | 操作 | `playground-licenses-list`              |
| 見つからない旨の案内                          | 表示 | `playground-licenses-not-found`         |
| 読み込み失敗の案内                            | 表示 | `playground-licenses-load-failed`       |
| 「読み直す」ボタン                            | 操作 | `playground-licenses-retry`             |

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

- 押したとき、使っている版の unkernel のソースを新しいタブで開く。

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

- 押したとき、`fukuemon.dev` のプレイグラウンドの一覧を開く。

### 見つからない旨の案内

#### 表示

- 状態 `not-found` のときだけ表示する。

### 読み込み失敗の案内

#### 表示

- 状態 `load-failed` のときだけ表示する。

### 「読み直す」ボタン

#### 表示

- 状態 `load-failed` のときだけ表示する。

#### 操作

- 押したとき、ページを読み直す。
