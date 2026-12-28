---
id: playground-code-db-reset-dialog
title: DB を初期の状態に戻す確認ダイアログ
kind: dialog
roles: [訪問者]
viewports: [desktop, mobile]
---

# playground-code-db-reset-dialog DB を初期の状態に戻す確認ダイアログ

## 概要

コードの実行環境の SQL パネルで「DB を初期の状態に戻す」を押したときに開き、DB だけを初期の状態へ戻す前に確認するダイアログである。
訪問者のファイルは残す。

## 状態

- confirming: 確認中（初期表示。やめるボタンへフォーカスを当てた状態）
- resetting: 戻し中（DB を初期化している間）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "確認中"

    未撮影

=== "戻し中"

    未撮影

<!-- screens:snapshots:end -->

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | ダイアログ本体 | 表示 | `playground-code-db-reset-dialog` |
| 1-1 | ダイアログ見出し | 表示 |  |
| 1-2 | 確認の説明と注意 | 表示 |  |
| 1-3 | 「やめる」ボタン | 操作 | `playground-code-db-reset-dialog-cancel` |
| 1-4 | 「DB を初期の状態に戻す」ボタン | 操作 | `playground-code-db-reset-dialog-submit` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### ダイアログ本体

#### 概要

確認の問い、説明、注意、およびフッターのボタンを包むモーダルダイアログである。
開いた直後は「やめる」ボタンにフォーカスを当てる。

#### 操作

- 確認中に Escape キーを押したとき、または背景を押したとき、何も変えずにダイアログを閉じる。
  - ダイアログを閉じる
- 確認中に Dialog 標準の「閉じる」ボタン（`aria-label="閉じる"`、`data-testid` なし）を押したとき、何も変えずにダイアログを閉じて元の画面へ戻る。
  - ダイアログを閉じる

### ダイアログ見出し

#### 概要

ダイアログの問いを示す見出しである。

#### 値のソース

「DB を初期の状態に戻しますか」を表示する。

### 確認の説明と注意

#### 概要

確定すると失われるものと残るもの、および操作を取り消せないことを示す本文である。

#### 値のソース

「DB を消し、初期のデータを入れ直します。SQL のペインと Go と Node のコードで入れた行は消えます。訪問者のファイルは残ります。」と、赤い文字の「この操作は取り消せません。」を表示する。

### 「やめる」ボタン

#### 概要

何も変えずにダイアログを閉じるボタンである。

#### 活性

- 戻し中のとき、押せない。

#### 操作

- 押したとき、何も変えずにダイアログを閉じる。
  - ダイアログを閉じる

### 「DB を初期の状態に戻す」ボタン

#### 概要

DB を消去し初期のデータを入れ直す確定ボタンである。
データを失う操作のため危険色のボタンで描く。

#### 活性

- 戻し中のとき、読み込み中を表示し、重ねて押せない。

#### 操作

- 押したとき、戻し中の状態にして DB を消去し初期のデータを入れ直す。
  - 状態 `resetting` を表示する
- 初期化が終わったとき、ダイアログを閉じて SQL パネルの表示を更新する。
  - ダイアログを閉じる

## 未確認事項

- このダイアログ本体と要素 ID `playground-code-db-reset-dialog` は旧仕様書から引き継いだコード側未実装の先行仕様である（判断者: オーナー、期限目安: `#395`）。確定とやめるの `playground-code-db-reset-dialog-submit` と `playground-code-db-reset-dialog-cancel` も未実装である。
- このダイアログは画面が無いので、状態 `confirming` と `resetting` を撮影していない。
