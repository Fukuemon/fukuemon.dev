---
id: sample-create-dialog
title: <ダイアログの日本語名>
kind: dialog
roles: [<ロール名>]
viewports: [desktop, mobile]
---

# sample-create-dialog <ダイアログの日本語名>

## 概要

<!-- どの画面から開かれ、何を確定または取り消すダイアログかを 1〜2 文で書く -->

## 状態

- form: 入力中（初期表示およびバリデーションエラー表示を含む）
- submitting: 送信中（二重送信を防ぐ待機状態）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "入力中"

    未撮影

=== "送信中"

    未撮影

<!-- screens:snapshots:end -->

## 構成要素

<!-- screens:elements:start（生成。直すときは Story かコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | コンポーネント | 要素 ID（data-testid） |
| --- | --- | --- | --- | --- |
| 1 | ダイアログ見出し | 表示 | DialogTitle | |
| 2 | 名前の入力欄 | 入力 | TextField | `sample-create-dialog-name` |
| 3 | 「キャンセル」ボタン | 操作 | Button | `sample-create-dialog-cancel` |
| 4 | 「登録する」ボタン | 操作 | Button | `sample-create-dialog-submit` |
<!-- screens:elements:end -->

## 構成要素の詳細

### 名前の入力欄

#### 概要

登録する利用者の名前を入れる欄。

#### 入力

- 80 文字を超えて入力したとき、81 文字目から受け付けない。

### 「キャンセル」ボタン

#### 活性

- 送信中のとき、押せない。

#### 操作

- 押したとき、入力を捨ててダイアログを閉じる。
  - ダイアログを閉じる

### 「登録する」ボタン

#### 活性

- 名前の入力欄が空のとき、押せない。
- 送信中のとき、押せない。

#### 操作

- 押したとき、入力した名前で利用者を登録する。
  <!-- API の設計の PR/MR で書く。画面の PR/MR では書かず、未定の API は ## 未確認事項 に書く
  - API: `<operationId>` (`POST /v1/samples`)
    - パラメーター
      - `name`: 名前の入力欄の値
    - 正常時（`201`）
      - ダイアログを閉じる
    - 異常時（`400`）
      - 状態 `form` を表示する
  -->

## 未確認事項

<!-- 未決の仕様があれば箇条書きで書く。無ければこのセクションごと省いてよい -->
