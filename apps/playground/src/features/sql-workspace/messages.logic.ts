/** SQL だけの画面の、保存の状態のヘルプの説明。SQL には保存の上限が無いので、上限の行を出さない。 */
export const SQL_SAVE_HELP_LINES = [
  "SQL を変えると、このブラウザに自動で保存します。",
  "「保存できません」: このブラウザでは保存できないか、保存に失敗しました。SQL を変えると、もう一度保存します。",
] as const;

/** SQL のパネルだけを出すときの、「初期の状態に戻す」の確認の文。 */
export const SQL_ONLY_RESET_MESSAGE =
  "DB と、SQL の入力欄の SQL を消し、記事の初期の状態に戻します。";

/**
 * DB を使う node のプロジェクトを `runtimes=sql` で開いた画面で、トランザクションを開いたままのときに出す案内。
 * Node の実行環境は動いていないので、待つ接続は無い。
 */
export const SQL_ONLY_TRANSACTION_HINT =
  "COMMIT を実行するまで、変更は DB に書き込まれません。ページを閉じると、COMMIT していない変更は消えます。";
