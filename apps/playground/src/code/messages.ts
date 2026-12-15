import type { BootFailureReason } from "@fukuemon/node-runtime";

import type { Sample } from "../data/samples/samples";
import { BYTES_PER_MB, SAVE_LIMIT } from "./save-rules";

export const SUPPORTED_BROWSERS = "デスクトップの Chrome か Edge の最新版で開いてください。";

const REASONS: Record<BootFailureReason, string> = {
  "not-isolated": "このブラウザでは、Node の実行環境を動かせません。",
  timeout: "実行環境の起動が 30 秒で終わりませんでした。",
  failed: "実行環境を起動できませんでした。",
};

/** 実行環境を起動できなかった理由と、対応するブラウザの文。端末とプレビューのペインに出す。 */
export const bootFailureMessage = (reason: BootFailureReason) =>
  `${REASONS[reason]}${SUPPORTED_BROWSERS}`;

type SaveState = {
  canSave: boolean;
  installing: boolean;
  overLimit: boolean;
  saveFailed: boolean;
};

/**
 * ヘッダに出すプロジェクトの名前。記事のプロジェクトは、埋め込みの ID の 2 つ目の区切り（記事の中のプロジェクトの名前）を出す。
 * 記事から開いていないサンプルは、サンプルの表示の名前を出す。
 */
export const projectName = ({ embedId, sample }: { embedId?: string; sample?: Sample }) =>
  embedId?.split("/")[1] ?? sample?.name ?? "";

/**
 * ヘッダの保存の状態のラベル。保存できない理由と保存していない理由は「?」のヘルプで出す。
 * 何も変えていない間は、記事の初期のファイルのままなので「保存しました」にする。
 */
export const saveStatusLabel = ({ canSave, installing, overLimit, saveFailed }: SaveState) => {
  if (!canSave) return "保存できません";
  if (installing) return "読み込み中";
  if (overLimit) return "保存していません";
  if (saveFailed) return "保存できません";
  return "保存しました";
};

/** 保存の状態のヘルプの説明に、1 項目ずつ出す文。 */
export const SAVE_HELP_LINES = [
  "ファイルを変えると、このブラウザに自動で保存します。",
  "「保存できません」: このブラウザでは保存できないか、保存に失敗しました。ファイルを変えると、もう一度保存します。",
  `「保存していません」: ファイルが ${SAVE_LIMIT.files} 個か ${SAVE_LIMIT.bytes / BYTES_PER_MB} MB を超えました。`,
] as const;

/** SQL だけの画面の、保存の状態のヘルプの説明。SQL には保存の上限が無いので、上限の行を出さない。 */
export const SQL_SAVE_HELP_LINES = [
  "SQL を変えると、このブラウザに自動で保存します。",
  "「保存できません」: このブラウザでは保存できないか、保存に失敗しました。SQL を変えると、もう一度保存します。",
] as const;

/** 「初期の状態に戻す」の確認の文。DB を使うプロジェクトでは、DB と SQL の入力欄も戻ることを書く。 */
export const resetConfirmMessage = (database: boolean) =>
  database
    ? "保存したファイルと DB と、SQL の入力欄の SQL を消し、記事の初期の状態に戻します。"
    : "保存したファイルを消し、記事の初期の状態に戻します。";

/** SQL のパネルだけを出すときの、「初期の状態に戻す」の確認の文。 */
export const SQL_ONLY_RESET_MESSAGE =
  "DB と、SQL の入力欄の SQL を消し、記事の初期の状態に戻します。";

/** 「初期の状態に戻す」の確認の testid。コードを動かす画面と、SQL のパネルだけの画面で同じにする。 */
export const RESET_DIALOG_TEST_IDS = {
  dialog: "playground-code-reset-dialog",
  confirm: "playground-code-reset-dialog-submit",
  cancel: "playground-code-reset-dialog-cancel",
};

/** ファイルの一覧の、移す先を選ぶダイアログの testid。 */
export const MOVE_DIALOG_TEST_IDS = {
  moveDialog: "playground-code-file-move-dialog",
  moveConfirm: "playground-code-file-move-dialog-submit",
  moveCancel: "playground-code-file-move-dialog-cancel",
};

export const SAMPLE_SWITCH_DIALOG_TEST_IDS = {
  dialog: "playground-code-sample-switch-dialog",
  confirm: "playground-code-sample-switch-dialog-submit",
  cancel: "playground-code-sample-switch-dialog-cancel",
};

// 2 つの待ちは続けて起きるので、文を替えない。替えると、スクリーンリーダーが 2 回読み上げる（packages/ui/design/components.md の PageLoading）
/** プロジェクトの読み込みと起動の、画面を覆う待ちの文。 */
export const BOOT_LABEL = "実行環境を起動しています";

/** 起動の進みの題。プレビューの代わりに出す。 */
export const BOOTING_TITLE = "Node の実行環境を起動しています";

/** 起動の進みの本文。初めての訪問と初期の状態に戻した後は、npm install の後に自動で実行する。 */
export const bootingMessage = (autoStart: boolean) =>
  autoStart
    ? "npm install を実行しています。終わるとプレビューを表示します。"
    : "npm install を実行しています。終わったら実行を押してください。";

export const INSTALL_FAILED_TITLE = "npm install が失敗しました";

export const INSTALL_FAILED_MESSAGE =
  "ログの出力を確かめ、ファイルを直してから「実行環境を起動し直す」を押してください。";

export const RELOAD_NOTICE_TITLE = "メモリが足りなくなり、ページを読み込み直しました";

/** 読み込み直しの知らせの本文。restored は保存したファイルが残っていたとき、missing は残っていなかったか、保存の領域を読めなかったときである。 */
export const reloadNoticeMessage = (notice: "restored" | "missing") =>
  `${notice === "restored" ? "保存したファイルを開き直しました。" : "保存したファイルは残っていませんでした。"}node_modules、ログの出力、動いていたサーバーは消えました。作ったプロジェクトのフォルダで npm install を実行し直してください。`;

export const WAITING_RUN_TITLE = "実行を押すと、開発サーバーを起動します";

export const WAITING_RUN_MESSAGE = "依存のインストールは終わりました。";

export const PREVIEW_TIMEOUT_MS = 30_000;

export const PREVIEW_TIMEOUT_MESSAGE = `プレビューが 30 秒で読み込まれませんでした。${SUPPORTED_BROWSERS}`;

/** 別のタブで開くボタンの説明。プレビューのサーバーは、このブラウザの中で動くためである。 */
export const OPEN_TAB_DESCRIPTION = "このブラウザの別のタブでだけ開けます";

/** ログの端末に足す、自動で実行したコマンドが 0 でない終了コードで終わったことの行。 */
export const commandFailedLine = (command: string, code: number) =>
  `${command} が終了コード ${code} で終わりました。`;

/** SQL のペインの入力欄の、最初の SQL。 */
export const SQL_PANE_QUERY = "-- Node のコードと同じ DB に、SQL を実行します\nselect now();\n";

/** SQL のパネルがトランザクションを開いたままのときに出す案内。Node のコードの接続は、上限なしで待つ (docs/adr/shared-pglite.md)。 */
export const SQL_TRANSACTION_HINT =
  "COMMIT か ROLLBACK を実行するまで、Node のコードの DB の接続は待ちます。";

/**
 * DB を使う node のプロジェクトを `runtimes=sql` で開いた画面で、トランザクションを開いたままのときに出す案内。
 * Node の実行環境は動いていないので、待つ接続は無い。
 */
export const SQL_ONLY_TRANSACTION_HINT =
  "COMMIT を実行するまで、変更は DB に書き込まれません。ページを閉じると、COMMIT していない変更は消えます。";

/** DB が止まったときに、SQL のペインに出す復帰の案内。 */
export const SQL_STOPPED_HINT = "次に実行すると、DB を開き直します。";

/** 下のパネルのネットワークのタブの文。記録があれば件数を添える。 */
export const httpTabLabel = (count: number) =>
  count === 0 ? "ネットワーク" : `ネットワーク（${count}）`;

/** 補助のキーの「貼り付け」で、クリップボードの文字を読めなかったときの文。 */
export const pasteFailedMessage = "貼り付けられませんでした";

/** 文字の面の使い方の文。 */
export const terminalTextHint = "長押しで文字を選び、コピーできます";

/** iOS と iPadOS で、訪問者がログの端末で install のコマンドを打ったときに、端末の上に出す注意の題と本文。 */
export const INSTALL_WARNING_TITLE = "iPhone と iPad では、メモリが足りなくなることがあります";
export const INSTALL_WARNING_MESSAGE =
  "大きなパッケージをインストールすると、ブラウザがページを読み込み直し、node_modules とログの出力が消えます。保存したファイルも残らないことがあります。パソコンのブラウザでは、メモリに余裕があります。";
