---
id: sample-list
title: <画面の日本語名>
kind: screen
url: /samples
roles: [<ロール名>]
viewports: [desktop, mobile]
---

# sample-list <画面の日本語名>

## 概要

<!-- 誰が何のために使い、どの業務上の制約を守る画面かを 1〜3 文で書く -->

## 状態

- initial: 初期表示（データが 1 件以上あるとき）
- empty: 空表示（該当データが 0 件のとき）
- error: 取得失敗（初期データの取得に失敗したとき）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "初期表示"

    未撮影

=== "空表示"

    未撮影

=== "取得失敗"

    未撮影

<!-- screens:snapshots:end -->

## 画面表示時

<!-- API の設計の PR/MR で書く。画面の PR/MR では書かず、未定の API は ## 未確認事項 に書く
- API: `<operationId>` (`GET /v1/samples`)
  - パラメーター
    - `q`: URL クエリ `q`（未指定のときは全件）
  - 正常時（`200`）
    - 1 件以上なら状態 `initial`、0 件なら状態 `empty` を表示する
  - 異常時（それ以外）
    - 状態 `error` を表示する
-->

## 構成要素

<!-- screens:elements:start（生成。直すときは Story かコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | コンポーネント | 要素 ID（data-testid） |
| --- | --- | --- | --- | --- |
| 1 | 画面見出し | 表示 | （HTML） | |
| 2 | 検索キーワードの入力欄 | 入力 | TextField | `sample-list-search` |
| 3 | サンプルの表 | 表示 | Table | `sample-list-results` |
| 3-1 | 名前の列 | 表示 | （HTML） | |
| 4 | 「新規作成」ボタン | 操作 | Button | `sample-list-create` |
<!-- screens:elements:end -->

## 構成要素の詳細

### サンプルの表

#### 概要

検索の条件に合うサンプルを 1 行ずつ並べる表。

#### 値のソース

- 表示値: `items[].id`, `items[].name`

### 検索キーワードの入力欄

#### 入力

- 100 文字を超えて入力したとき、101 文字目から受け付けない。

### 「新規作成」ボタン

#### 表示

- ログインした利用者が編集権限を持つときだけ表示する。

#### 活性

- 一覧の読み込み中のとき、押せない。

#### 操作

- 押したとき、新規作成のダイアログを開く。
  - ダイアログ: `sample-create-dialog` を開く

## 未確認事項

<!-- 未決の仕様があれば箇条書きで書く。無ければこのセクションごと省いてよい -->
