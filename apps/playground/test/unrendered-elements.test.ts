import { describe, expect, it } from "vitest";

import { UNRENDERED_ELEMENTS } from "../e2e/screens/unrendered-elements";

describe("撮れない構成要素の一覧", () => {
  // constraint: 表との比較は親を見ないので、コードの入れ子と同じ親をここで固定する
  it("コードの目印の内側にある要素は、その目印を親に持つ", () => {
    const children: Record<string, string[]> = {};
    for (const { screenId, name, parent } of UNRENDERED_ELEMENTS) {
      if (parent !== undefined) (children[`${screenId} の ${parent}`] ??= []).push(name);
    }

    const dialog = ["ダイアログ見出し", "確認の説明と注意", "「やめる」ボタン"];
    expect(children).toEqual({
      "playground-code-db-reset-dialog の ダイアログ本体": [
        ...dialog,
        "「DB を初期の状態に戻す」ボタン",
      ],
      "playground-code-disk-clear-dialog の ダイアログ本体": [
        ...dialog,
        "「持続ディスクを消す」ボタン",
      ],
      "playground-code の 起動の進み": ["「実行環境を再起動」ボタン"],
      "playground-code の ファイルの一覧のドロワー": ["ドロワーを閉じるボタン"],
      "playground-code の ターミナル": [
        "補助のキーの行",
        "「選択」ボタン",
        "「貼り付け」ボタン",
        "「Ctrl」ボタン",
        "「Alt」ボタン",
        "「Shift」ボタン",
        "貼り付けの失敗の文",
      ],
      "playground-code の 結果の表": ["結果の行数", "1 ページの行の数", "ページ送り"],
      "playground-code の プロジェクトを読み込めなかったことの文": [
        "読み込み失敗の「再読み込み」ボタン",
      ],
      "playground-code の キーの列": ["キーの列の「実行」ボタン", "「キーボードを閉じる」ボタン"],
      "playground-licenses の 読み込み失敗の案内": ["読み込み失敗の「再読み込み」ボタン"],
    });
  });
});
