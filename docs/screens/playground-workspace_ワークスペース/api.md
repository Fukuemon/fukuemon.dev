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
| ER 図              | DB のテーブル、列、外部キー          |                |            |

## 条件の対応

なし。

## 要素の testid

| 要素名                             | testid                               |
| ---------------------------------- | ------------------------------------ |
| 初期の状態に戻す                   | `playground-workspace-reset`         |
| 保存の状態                         | `playground-workspace-save-status`   |
| 実行                               | `playground-workspace-run`           |
| ファイルの一覧                     | `playground-workspace-files`         |
| ファイルのタブ                     | `playground-workspace-file-tabs`     |
| エディタ                           | `playground-workspace-editor`        |
| 起動の進み                         | `playground-workspace-booting`       |
| ログ                               | `playground-workspace-log`           |
| 再読み込み                         | `playground-workspace-reload`        |
| URL の入力欄                       | `playground-workspace-url`           |
| 別のタブで開く                     | `playground-workspace-open-tab`      |
| プレビュー                         | `playground-workspace-preview`       |
| パネルのタブ                       | `playground-workspace-panel-tabs`    |
| SQL の入力欄                       | `playground-workspace-sql-input`     |
| SQL を実行                         | `playground-workspace-sql-run`       |
| DB を初期の状態に戻す              | `playground-workspace-db-reset`      |
| 結果の表                           | `playground-workspace-sql-result`    |
| ER 図                              | `playground-workspace-er`            |
| 持続ディスクを消す                 | `playground-workspace-disk-clear`    |
| シェル                             | `playground-workspace-shell`         |
| ビルドのエラー                     | `playground-workspace-build-error`   |
| 確認のダイアログ                   | `playground-workspace-reset-dialog`  |
| キャンセル                         | `playground-workspace-reset-cancel`  |
| ダイアログの初期の状態に戻す       | `playground-workspace-reset-confirm` |
| プロジェクトが見つからないことの文 | `playground-workspace-not-found`     |
| 一覧へのリンク                     | `playground-workspace-list-link`     |
| 下のタブ                           | `playground-workspace-mobile-tabs`   |

## API の操作

| operationId | 使う場面 |
| ----------- | -------- |

なし。
画面は HTTP の API を呼ばない。
実行環境の操作は、[プレイグラウンドのワークスペースの Design Doc](../../design/features/playground-workspace/DesignDoc.md) にある。
