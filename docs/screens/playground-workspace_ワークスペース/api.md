# playground-workspace API との対応

[ワークスペース](index.md) の項目と、画面の型の項目、API の項目の対応。画面を作る人と、仕様と実装を照らす人が読む。
画面は実装の前で、画面の型はまだ無い。

## 値の対応

| 要素名             | 表示する値                           | 画面の型の項目 | API の項目 |
| ------------------ | ------------------------------------ | -------------- | ---------- |
| プロジェクトの名前 | プロジェクトの名前                   |                |            |
| 保存の状態         | 保存の状態の文言                     |                |            |
| ファイルの一覧     | プロジェクトのファイルとディレクトリ |                |            |
| URL の入力欄       | プレビューで開いている URL           |                |            |
| 結果の表           | 最後に実行した SQL の結果            |                |            |
| 結果の行数         | 結果の全体の行の数と、切ったかどうか |                |            |
| ER 図              | DB のテーブル、列、外部キー          |                |            |

## 条件の対応

| 条件                                                 | 判定に使う値 | テスト |
| ---------------------------------------------------- | ------------ | ------ |
| 訪問者が、このプロジェクトのファイルを保存している。 |              |        |
| npm install が終わっている。                         |              |        |

## 要素の testid

| 要素名                             | testid                                    |
| ---------------------------------- | ----------------------------------------- |
| 初期の状態に戻す                   | `playground-workspace-reset`              |
| 保存の状態                         | `playground-workspace-save-status`        |
| 保存の状態のヘルプ                 | `playground-workspace-help`               |
| 保存の状態のヘルプの説明           | `playground-workspace-help-text`          |
| 実行                               | `playground-workspace-run`                |
| ファイルの一覧                     | `playground-workspace-files`              |
| ファイルのタブ                     | `playground-workspace-file-tabs`          |
| エディタ                           | `playground-workspace-editor`             |
| 起動の進み                         | `playground-workspace-booting`            |
| 実行待ちの案内                     | `playground-workspace-waiting-run`        |
| パネルのタブ                       | `playground-workspace-panel-tabs`         |
| 実行環境を起動し直す               | `playground-workspace-restart`            |
| ログ                               | `playground-workspace-log`                |
| 再読み込み                         | `playground-workspace-reload`             |
| URL の入力欄                       | `playground-workspace-url`                |
| 別のタブで開く                     | `playground-workspace-open-tab`           |
| プレビュー                         | `playground-workspace-preview`            |
| SQL の入力欄                       | `playground-workspace-sql-input`          |
| SQL を実行                         | `playground-workspace-sql-run`            |
| DB を初期の状態に戻す              | `playground-workspace-db-reset`           |
| 結果の表                           | `playground-workspace-sql-result`         |
| 結果の行数                         | `playground-workspace-sql-count`          |
| 1 ページの行の数                   | `playground-workspace-sql-page-size`      |
| ページ送り                         | `playground-workspace-sql-pager`          |
| ER 図                              | `playground-workspace-er`                 |
| シェルの説明                       | `playground-workspace-shell-description`  |
| 持続ディスクを消す                 | `playground-workspace-disk-clear`         |
| シェル                             | `playground-workspace-shell`              |
| ビルドのエラー                     | `playground-workspace-build-error`        |
| キャンセル                         | `playground-workspace-dialog-cancel`      |
| 初期の状態に戻す確認               | `playground-workspace-reset-dialog`       |
| ダイアログの初期の状態に戻す       | `playground-workspace-reset-confirm`      |
| DB を初期の状態に戻す確認          | `playground-workspace-db-reset-dialog`    |
| ダイアログの DB を初期の状態に戻す | `playground-workspace-db-reset-confirm`   |
| 持続ディスクを消す確認             | `playground-workspace-disk-clear-dialog`  |
| ダイアログの持続ディスクを消す     | `playground-workspace-disk-clear-confirm` |
| プロジェクトが見つからないことの文 | `playground-workspace-not-found`          |
| 一覧へのリンク                     | `playground-workspace-list-link`          |
| ツールバー                         | `playground-workspace-toolbar`            |
| 下のタブ                           | `playground-workspace-mobile-tabs`        |
| メニュー                           | `playground-workspace-menu`               |
| メニューの初期の状態に戻す         | `playground-workspace-menu-reset`         |
| メニューの実行環境を起動し直す     | `playground-workspace-menu-restart`       |
| メニューの保存の状態のヘルプ       | `playground-workspace-menu-help`          |
| ファイルを選ぶ                     | `playground-workspace-file-picker`        |
| ファイルの一覧のドロワー           | `playground-workspace-file-drawer`        |
| 閉じる                             | `playground-workspace-file-drawer-close`  |
| ターミナルの切り替え               | `playground-workspace-terminal-switch`    |
| SQL の切り替え                     | `playground-workspace-sql-switch`         |

## API の操作

| operationId | 使う場面 |
| ----------- | -------- |

なし。
画面は、operationId を持つ API を呼ばない。
プロジェクトの JSON の読み込みと、実行環境の操作は、[プレイグラウンドのワークスペースの Design Doc](../../design/features/playground-workspace/DesignDoc.md) にある。

## 状態と失敗の要因

| 状態                       | 出す文                                                                           | 要因                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| プロジェクトが見つからない | 「プロジェクトが見つかりません。プレイグラウンドの一覧から開き直してください。」 | プロジェクトの JSON の `fetch` が 404 を返す                                                         |
| プロジェクトが見つからない | 「プロジェクトを読み込めませんでした。」                                         | プロジェクトの JSON の `fetch` が 404 以外で失敗するか、届かないか、読んだ JSON が schema に合わない |
