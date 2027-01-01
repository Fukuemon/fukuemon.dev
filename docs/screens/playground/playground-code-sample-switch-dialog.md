---
id: playground-code-sample-switch-dialog
title: サンプル切り替え確認ダイアログ
kind: dialog
roles: [訪問者]
viewports: [desktop, mobile]
---

# playground-code-sample-switch-dialog サンプル切り替え確認ダイアログ

## 概要

コードの実行環境のサンプルメニューで別のサンプルを選び、失われる変更があるときに開く確認ダイアログ。  
保存済みの変更はサンプルごとに残るため、失われる変更が無いときは開かずに切り替える。

## 状態

- confirming: 確認中（初期表示。やめるボタンへフォーカスを当てた状態）
- switching: 切り替え中（選択したサンプルの URL へページを読み込み直している間）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "確認中"

    === "desktop"

        ![確認中（desktop）](../_snapshots/playground-code-sample-switch-dialog/confirming.desktop.marked.png)

    === "mobile"

        ![確認中（mobile）](../_snapshots/playground-code-sample-switch-dialog/confirming.mobile.marked.png)

=== "切り替え中"

    === "desktop"

        ![切り替え中（desktop）](../_snapshots/playground-code-sample-switch-dialog/switching.desktop.marked.png)

    === "mobile"

        ![切り替え中（mobile）](../_snapshots/playground-code-sample-switch-dialog/switching.mobile.marked.png)

<!-- screens:snapshots:end -->

## 画面表示時

- Node の画面では、保存の上限を超えたとき、保存に失敗したとき、または保存を待っている変更があるときに開く。
- SQL だけの画面では、次のどれかのときに開く。
  - 入力欄の SQL を保存できていないとき
  - 保存に失敗したとき
  - DB を変える SQL を実行した後
  - SQL を実行している間（実行中の SELECT を含む）
  - トランザクションを開いたままにしている間
- SQL だけの画面で、上のどれにも当てはまらないとき（SELECT だけを実行し終えた後、`COMMIT` か `ROLLBACK` で閉じた後に DB を変えていないとき、開いただけのときなど）は開かない。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | ダイアログ本体 | 表示 | `playground-code-sample-switch-dialog` |
| 1-1 | ダイアログ見出し | 表示 | `playground-code-sample-switch-dialog-title` |
| 1-2 | 確認の説明 | 表示 | `playground-code-sample-switch-dialog-body` |
| 1-3 | 「やめる」ボタン | 操作 | `playground-code-sample-switch-dialog-cancel` |
| 1-4 | 「切り替える」ボタン | 操作 | `playground-code-sample-switch-dialog-submit` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### ダイアログ本体

#### 概要

確認の問い、説明、フッターのボタンを含むモーダルダイアログ。  
開いた直後は「やめる」ボタンにフォーカスを当てる。  
ブラウザの履歴キャッシュ（bfcache）から復帰したときは、切り替え中の状態を解除してダイアログを閉じる。  
ただし、確定待ちの「初期の状態に戻す」を確定してページを移った後に bfcache から復帰したときは、ページを読み込み直して初期の状態を表示する。

#### 操作

- 確認中に Escape キーを押したとき、または背景を押したとき、切り替えを取りやめてダイアログを閉じる。
  - ダイアログを閉じる
- 確認中に Dialog 標準の「閉じる」ボタン（`aria-label="閉じる"`、`data-testid` なし）を押したとき、切り替えを取りやめてダイアログを閉じて元の画面へ戻る。
  - ダイアログを閉じる

### ダイアログ見出し

#### 概要

ダイアログの問いを示す見出し。

#### 値のソース

「サンプルを切り替えますか」を表示する。

### 確認の説明

#### 概要

切り替えると保存していない変更が失われることを伝える本文。

#### 値のソース

「保存していない変更は消えます。」を表示する。

### 「やめる」ボタン

#### 概要

切り替えを取りやめてダイアログを閉じるボタン。

#### 活性

- 切り替え中のとき、押せない。

#### 操作

- 押したとき、切り替えを取りやめてダイアログを閉じる。
  - ダイアログを閉じる

### 「切り替える」ボタン

#### 概要

選んだサンプルの URL へページを読み込み直す確定ボタン。  
保存していない変更を失う操作のため危険色のボタンで表示する。

#### 活性

- 切り替え中のとき、読み込み中を表示し、重ねて押せない。

#### 操作

- 押したとき、切り替え中の状態にして選んだサンプルのページを読み込み直して開く。
  - 状態 `switching` を表示する
