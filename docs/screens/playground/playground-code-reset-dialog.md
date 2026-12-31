---
id: playground-code-reset-dialog
title: 初期の状態に戻す確認ダイアログ
kind: dialog
roles: [訪問者]
viewports: [desktop, mobile]
---

# playground-code-reset-dialog 初期の状態に戻す確認ダイアログ

## 概要

コードの実行環境で DB を書き換えた後、または未確定トランザクションがある状態で「初期の状態に戻す」を押したときに開く確認ダイアログ。  
SQL だけの教材と DB を使う Node の教材の両方を対象にし、保存したファイルと DB と SQL の入力欄を戻す前に確認する。  
シェルの持続ディスクは消さない。

DB への書き換えも未確定トランザクションも無いときは、ダイアログを開かずに画面表示だけを初期の状態に戻し、「取り消す」付きの Toast を 5 秒間表示する。  
ポインタかフォーカスがある間と「お知らせ」の面を開いている間は、この 5 秒を数えない。  
DB を使う Node の教材で書き換えの判定が済んでいないときは、確定の前に判定を最長 3 秒待つ。  
DB を使う Node の教材で、3 秒待っても判定が済まないとき、判定に失敗したとき、または消す直前に書き換えか未判定が分かったときは、消さずに表示を戻してこの確認ダイアログを開く。  
SQL だけの画面では、確定待ちの間に書き換えか未確定トランザクションが分かったら、すぐ表示を戻してこの確認ダイアログを開く。

## 状態

- confirming: 確認中（初期表示。やめるボタンへフォーカスを当てた状態）
- resetting: 戻し中（初期の状態へ戻す処理を実行している間）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "確認中"

    === "desktop"

        ![確認中（desktop）](../_snapshots/playground-code-reset-dialog/confirming.desktop.marked.png)

    === "mobile"

        ![確認中（mobile）](../_snapshots/playground-code-reset-dialog/confirming.mobile.marked.png)

=== "戻し中"

    === "desktop"

        ![戻し中（desktop）](../_snapshots/playground-code-reset-dialog/resetting.desktop.marked.png)

    === "mobile"

        ![戻し中（mobile）](../_snapshots/playground-code-reset-dialog/resetting.mobile.marked.png)

<!-- screens:snapshots:end -->

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | ダイアログ本体 | 表示 | `playground-code-reset-dialog` |
| 1-1 | ダイアログ見出し | 表示 | `playground-code-reset-dialog-title` |
| 1-2 | 確認の説明と注意 | 表示 | `playground-code-reset-dialog-body` |
| 1-3 | 「やめる」ボタン | 操作 | `playground-code-reset-dialog-cancel` |
| 1-4 | 「初期の状態に戻す」ボタン | 操作 | `playground-code-reset-dialog-submit` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### ダイアログ本体

#### 概要

確認の問い、説明、注意、およびフッターのボタンを含むモーダルダイアログ。  
開いた直後は「やめる」ボタンにフォーカスを当てる。

#### 操作

- 確認中に Escape キーを押したとき、または背景を押したとき、何も変えずにダイアログを閉じる。
  - ダイアログを閉じる
- 確認中に Dialog 標準の「閉じる」ボタン（`aria-label="閉じる"`、`data-testid` なし）を押したとき、何も変えずにダイアログを閉じて元の画面へ戻る。
  - ダイアログを閉じる

### ダイアログ見出し

#### 概要

ダイアログの問いを示す見出し。

#### 値のソース

「初期の状態に戻しますか」を表示する。

### 確認の説明と注意

#### 概要

確定すると失われるものと、操作を取り消せないことを示す本文。

#### 値のソース

利用している構成に応じて次の本文と、赤い文字の「この操作は取り消せません。」を表示する。

- Node の実行環境で DB を使うプロジェクトのときは「保存したファイル、DB、入力欄の SQL を消し、記事の初期状態に戻します。」を表示する。
- SQL のパネルだけの画面では「DB と入力欄の SQL を消し、記事の初期状態に戻します。」を表示する。

### 「やめる」ボタン

#### 概要

何も変えずにダイアログを閉じるボタン。

#### 活性

- 戻し中のとき、押せない。

#### 操作

- 押したとき、何も変えずにダイアログを閉じる。
  - ダイアログを閉じる

### 「初期の状態に戻す」ボタン

#### 概要

保存したファイル、DB、SQL の入力欄を消し、初期の状態へ戻す確定ボタン。  
データを失う操作のため危険色のボタンで表示する。

#### 活性

- 戻し中のとき、読み込み中を表示し、重ねて押せない。

#### 操作

- 押したとき、戻し中の状態にして、保存したデータと DB を消去し初期の状態へ戻す。
  - 状態 `resetting` を表示する
- 消去に成功して Node の実行環境を起動する画面のとき、初期のファイルで起動し直し、ダイアログを閉じる。
  - ダイアログを閉じる
- 消去に成功して SQL のパネルだけの画面のとき、DB と入力欄を初期の状態に戻し、ダイアログを閉じる。
  - ダイアログを閉じる
- 消去に失敗したとき、起動し直さずにダイアログを閉じ、呼び出し元の画面へ失敗の知らせを出す。
  - ダイアログを閉じる
- SQL のパネルだけの画面で保存した SQL の削除だけが失敗したとき、DB を消せた時点でトランザクションと書き換えの扱いを終え、入力欄と保存の状態を残してダイアログを閉じる。
  - ダイアログを閉じる

## 未確認事項

- `docs/screens/_snapshots/playground-code-reset-dialog/` の既存画像は、5 秒の遅延確定と「取り消す」を導入する前の画面を撮影したもの（追跡先: `#619`・`#622`・`#623`）。
