import { OTHER_TAB_HELP_DETAIL } from "../../shared/lib/other-tab";

/** 保存に失敗したときの本文。保存の状態のヘルプと通知で共有する。 */
export const SQL_SAVE_FAILED_DETAIL = "「保存」を押して、もう一度試してください。";

/** このブラウザでは保存できないときの本文。保存の状態のヘルプと通知で共有する。 */
export const SQL_SAVE_CANNOT_DETAIL =
  "このブラウザでは保存できません。変更はこのタブを閉じると消えます。";

/** SQL だけの画面の、保存の状態のヘルプの説明。SQL には保存の上限が無いので、「保存していません」は別のタブの保存だけを説明する。 */
export const SQL_SAVE_HELP_LINES = [
  "SQL を編集すると、このブラウザに自動で保存します。自動保存されるまでの間は「未保存」と表示し、「保存」を押すとすぐに保存します。",
  `「保存できませんでした」: ${SQL_SAVE_FAILED_DETAIL}`,
  `「保存できません」: ${SQL_SAVE_CANNOT_DETAIL}`,
  `「保存していません」: ${OTHER_TAB_HELP_DETAIL}`,
] as const;

/** SQL のパネルだけを出すときの、「初期の状態に戻す」の確認の文。 */
export const SQL_ONLY_RESET_MESSAGE = "DB と入力欄の SQL を消し、記事の初期状態に戻します。";

/**
 * DB を使う node のプロジェクトを `runtimes=sql` で開いた画面で、トランザクションを開いたままのときに出す案内。
 * Node の実行環境は動いていないので、待つ接続は無い。
 */
export const SQL_ONLY_TRANSACTION_HINT =
  "COMMIT を実行するまで、変更は確定しません。ページを閉じると、確定していない変更は消えます。";

/** DB を保存しない SQL の教材で、トランザクションを開いたままのときに出す案内。 */
export const SQL_ONLY_TRANSIENT_TRANSACTION_HINT =
  "COMMIT を実行するまで、変更は確定しません。この教材の DB は保存しないため、ページを閉じると全ての変更が消えます。";
