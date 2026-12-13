# playground-code API との対応

[コードの実行環境](index.md) の項目と、画面の型の項目、API の項目の対応。画面を作る人と、仕様と実装を照らす人が読む。
画面は実装の前で、画面の型はまだ無い。

## 値の対応

| 要素名                | 表示する値                                                        | 画面の型の項目 | API の項目 |
| --------------------- | ----------------------------------------------------------------- | -------------- | ---------- |
| プロジェクトの名前    | プロジェクトの名前                                                |                |            |
| 保存の状態            | 保存の状態の文言                                                  |                |            |
| ファイルの一覧        | プロジェクトのファイルとディレクトリ                              |                |            |
| パンくず              | エディタで開いているファイルのパス                                |                |            |
| ステータスバー        | カーソルの位置、インデント、言語                                  |                |            |
| URL の入力欄          | プレビューで開いている URL                                        |                |            |
| 結果の表              | 最後に実行した SQL の結果                                         |                |            |
| 結果の行数            | 結果の全体の行の数と、切ったかどうか                              |                |            |
| ER 図                 | DB のテーブル、列、外部キー                                       |                |            |
| パネルのタブ          | コンソールの記録の数と、HTTP のやり取りの数                       |                |            |
| コンソール            | コンソールの記録のログレベル、時刻、値、出力元                    |                |            |
| HTTP のやり取りの一覧 | HTTP のやり取りの送信元と送信先、メソッド、パス、ステータスコード |                |            |
| HTTP のやり取りの詳細 | 選んだ HTTP のやり取りのヘッダと本文                              |                |            |
| ログレベルの絞り込み  | ログレベルごとの行の数                                            |                |            |
| テーブルの一覧        | DB のテーブルと、列の名前、型、主キーと外部キー、NOT NULL         |                |            |
| 文字の面              | 「選択」を押した時点の、端末の画面とスクロールバックの文字        |                |            |

## 条件の対応

| 条件                                                                                                                                                                      | 判定に使う値                                                           | テスト                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `node` か `go` を選んでいるときは、訪問者が、このプロジェクトのファイルを保存している。`node` も `go` も選ばないときは、訪問者が、DB か SQL の入力欄の SQL を変えている。 |                                                                        |                                                               |
| 自動で実行した npm install が成功して終わっている。                                                                                                                       |                                                                        |                                                               |
| URL の search params に `project` が無く、記事に埋め込んでいない。                                                                                                        | 開いたプロジェクトのサンプル（`session.sample`）があり、埋め込みでない | `apps/playground/src/code/Toolbar.test.tsx`                   |
| `runtimes` で `node` か `go` を選んでいる。                                                                                                                               |                                                                        |                                                               |
| 画面を、記事に埋め込んでいない。                                                                                                                                          |                                                                        |                                                               |
| 幅が 768px 以上で、記事に埋め込んでいない。                                                                                                                               |                                                                        |                                                               |
| `runtimes` で `sql` を選んでいる。                                                                                                                                        |                                                                        |                                                               |
| 幅 768px 以上では、`sql` だけを選んでいるか、「テーブルの一覧の開閉」で開いている。幅 768px 未満では、「SQL の切り替え」か「SQL のペイン」で「テーブル」を選んでいる。    |                                                                        |                                                               |
| `runtimes` で `sql` とほかの実行環境を一緒に選んでいる。                                                                                                                  |                                                                        |                                                               |
| 幅が 768px 以上である。                                                                                                                                                   |                                                                        |                                                               |
| 高さが 500px 以上である。                                                                                                                                                 | 配置（`useLayoutMode`）が `short` でない                               |                                                               |
| 訪問者の端末が、指で触る端末である。                                                                                                                                      | CSS のメディア特性 `pointer: coarse` が当てはまる                      | `packages/ui/src/case/TerminalKeyBar/TerminalKeyBar.test.tsx` |
| 訪問者のブラウザが、クリップボードの文字を読める。                                                                                                                        | `navigator.clipboard.readText` がある                                  | `packages/ui/src/case/TerminalKeyBar/TerminalKeyBar.test.tsx` |
| プロジェクトのサーバーが待ち受けている。                                                                                                                                  | 実行環境の待ち受けたポートの一覧（`runtime.ports`）が空でない          |                                                               |
| 端末が iOS か iPadOS である。                                                                                                                                             | `@fukuemon/ui` の `isAppleTouchDevice` が true                         |                                                               |
| ページを開いたときに、読み込み直しを見分ける印が残っていた。                                                                                                              | sessionStorage の、訪問者のファイルの保存のキーごとの印                |                                                               |
| ページを開いた後に、「実行」も「実行環境を起動し直す」も押していない。                                                                                                    |                                                                        |                                                               |
| このページのログの端末で、訪問者が install のコマンドの行を打って Enter を押した。                                                                                        |                                                                        |                                                               |
| このタブで、install の前の注意をまだ出していない。                                                                                                                        | sessionStorage の印。使えないときはページのメモリ                      |                                                               |
| Enter を押した後に、「実行」も「実行環境を起動し直す」も押していない。                                                                                                    |                                                                        |                                                               |

## 要素の testid

| 要素名                             | testid                                   |
| ---------------------------------- | ---------------------------------------- |
| プロジェクトの名前                 | `playground-sample-menu`                 |
| サンプルのメニューの項目           | `playground-sample-menu-{サンプルの ID}` |
| サンプルの切り替えの確認           | `playground-sample-switch-dialog`        |
| ダイアログの切り替える             | `playground-sample-switch-confirm`       |
| 初期の状態に戻す                   | `playground-code-reset`                  |
| 保存の状態                         | `playground-code-save-status`            |
| 保存の状態のヘルプ                 | `playground-code-help`                   |
| 保存の状態のヘルプの説明           | `playground-code-help-text`              |
| 実行                               | `playground-code-run`                    |
| ファイルの一覧                     | `playground-code-files`                  |
| ファイルのタブ                     | `playground-code-file-tabs`              |
| エディタ                           | `playground-code-editor`                 |
| パンくず                           | `playground-code-breadcrumbs`            |
| ステータスバー                     | `playground-code-status-bar`             |
| 起動の進み                         | `playground-code-booting`                |
| 実行待ちの案内                     | `playground-code-waiting-run`            |
| パネルのタブ                       | `playground-code-panel-tabs`             |
| 実行環境を起動し直す               | `playground-code-restart`                |
| ログ                               | `playground-code-log`                    |
| install の前の注意                 | `playground-code-install-warning`        |
| 読み込み直しの知らせ               | `playground-code-reload-notice`          |
| 再読み込み                         | `playground-code-reload`                 |
| URL の入力欄                       | `playground-code-url`                    |
| 別のタブで開く                     | `playground-code-open-tab`               |
| プレビュー                         | `playground-code-preview`                |
| SQL の入力欄                       | `playground-code-sql-input`              |
| SQL を実行                         | `playground-code-sql-run`                |
| DB を初期の状態に戻す              | `playground-code-db-reset`               |
| 結果の表                           | `playground-code-sql-result`             |
| 結果の行数                         | `playground-code-sql-count`              |
| 1 ページの行の数                   | `playground-code-sql-page-size`          |
| ページ送り                         | `playground-code-sql-pager`              |
| ER 図                              | `playground-code-er`                     |
| シェルの説明                       | `playground-code-shell-description`      |
| 持続ディスクを消す                 | `playground-code-disk-clear`             |
| シェル                             | `playground-code-shell`                  |
| ビルドのエラー                     | `playground-code-build-error`            |
| ログレベルの絞り込み               | `playground-code-console-levels`         |
| コンソール                         | `playground-code-console`                |
| HTTP のやり取りの一覧              | `playground-code-http-list`              |
| HTTP のやり取りの詳細              | `playground-code-http-detail`            |
| キャンセル                         | `playground-code-dialog-cancel`          |
| 初期の状態に戻す確認               | `playground-code-reset-dialog`           |
| ダイアログの初期の状態に戻す       | `playground-code-reset-confirm`          |
| DB を初期の状態に戻す確認          | `playground-code-db-reset-dialog`        |
| ダイアログの DB を初期の状態に戻す | `playground-code-db-reset-confirm`       |
| 持続ディスクを消す確認             | `playground-code-disk-clear-dialog`      |
| ダイアログの持続ディスクを消す     | `playground-code-disk-clear-confirm`     |
| プロジェクトが見つからないことの文 | `playground-code-not-found`              |
| 一覧へのリンク                     | `playground-code-list-link`              |
| 一覧へ戻るリンク                   | `playground-code-back-link`              |
| ツールバー                         | `playground-code-toolbar`                |
| 下のタブ                           | `playground-code-mobile-tabs`            |
| メニュー                           | `playground-code-menu`                   |
| メニューのプレイグラウンドの一覧   | `playground-code-menu-list`              |
| メニューの初期の状態に戻す         | `playground-code-menu-reset`             |
| メニューの実行環境を起動し直す     | `playground-code-menu-restart`           |
| メニューの保存の状態のヘルプ       | `playground-code-menu-help`              |
| ファイルを選ぶ                     | `playground-code-file-picker`            |
| ファイルの一覧のドロワー           | `playground-code-file-drawer`            |
| 閉じる                             | `playground-code-file-drawer-close`      |
| ターミナルの切り替え               | `playground-code-terminal-switch`        |
| SQL の切り替え                     | `playground-code-sql-switch`             |
| SQL のペイン                       | `playground-code-sql-tabs`               |
| テーブルの一覧                     | `playground-code-tables`                 |
| テーブルの一覧の開閉               | `playground-code-tables-toggle`          |
| 補助のキーの行                     | `playground-code-terminal-keys`          |
| 選択                               | `playground-code-terminal-key-select`    |
| 貼り付け                           | `playground-code-terminal-key-paste`     |
| Ctrl                               | `playground-code-terminal-key-ctrl`      |
| Alt                                | `playground-code-terminal-key-alt`       |
| Shift                              | `playground-code-terminal-key-shift`     |
| 文字の面                           | `playground-code-terminal-text`          |
| 端末に戻る                         | `playground-code-terminal-text-close`    |
| 貼り付けの失敗の文                 | `playground-code-terminal-paste-error`   |
| 移す先を選ぶダイアログ             | `playground-code-move-dialog`            |
| ダイアログの移動する               | `playground-code-move-confirm`           |

プロジェクトの名前の `playground-sample-menu` は、サンプルを開いたときのボタンにだけ付く。記事から開いたときと記事に埋め込んだときの、文字だけの名前には付かない。

## API の操作

| operationId | 使う場面 |
| ----------- | -------- |

なし。
画面は、operationId を持つ API を呼ばない。
プロジェクトの JSON の読み込みと、実行環境の操作は、[プレイグラウンドのコードの実行環境の Design Doc](../../design/features/playground-code/DesignDoc.md) にある。

## 状態と失敗の要因

| 状態                       | 出す文                                                                                                               | 要因                                                                                                                                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| プロジェクトが見つからない | 「プロジェクトが見つかりません。プレイグラウンドの一覧から開き直してください。」                                     | プロジェクトの JSON の `fetch` が 404 を返すか、埋め込みの ID の形が誤っているか、読んだ本文が JSON でないか schema に合わないか、`runtimes` で選んだ実行環境で動かせないか、`project` が無く `sample` が知らない値である |
| プロジェクトが見つからない | 「プロジェクトを読み込めませんでした。」「読み直す」                                                                 | プロジェクトの JSON の `fetch` が 404 以外の失敗の応答を返すか、届かないか、本文を読む途中で通信が切れる                                                                                                                  |
| npm install の失敗         | 「npm install が失敗しました」「ログの出力を確かめ、ファイルを直してから「実行環境を起動し直す」を押してください。」 | npm install が 0 以外の終了コードで終わるか、起動できない                                                                                                                                                                 |
| 移す先の誤り               | 「<パス> は既にあります。別の名前にしてください。」                                                                  | 移す先のディレクトリに、同じ名前のファイルかディレクトリが、ファイルの一覧か実行環境のファイルシステムにある                                                                                                              |
| 移す先の誤り               | 「ディレクトリを、自分の中へは移せません。」                                                                         | 移す先が、移すディレクトリか、その下のディレクトリである                                                                                                                                                                  |
| 移す先の誤り               | 「移せませんでした。もう一度試してください。」                                                                       | 実行環境のファイルシステムで、名前の確認か移す操作が失敗する                                                                                                                                                              |
