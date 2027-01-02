import type { BootFailureReason, BootStage } from "@fukuemon/node-runtime";
import type { ElementMark } from "@fukuemon/ui";

import { BYTES_PER_MB, SAVE_LIMIT } from "../../../domain/project/save-rules.logic";
import { OTHER_TAB_HELP_DETAIL } from "../../../shared/lib/other-tab";
import type { FetchFailure } from "./launch/fetch-failure.logic";
import type { Startup } from "./session-state.logic";

/** ファイル操作の失敗の通知の ID。 */
export const FILE_FAILURE_NOTICE_ID = "file-failed";

/** 対応するブラウザの案内。実行環境を起動できなかったときと、プレビューが読み込めなかったときの文の後ろに付ける。 */
export const SUPPORTED_BROWSERS =
  "ブラウザと OS を最新版にするか、PC の Chrome か Edge で開いてください。";

const REASONS: Record<BootFailureReason, string> = {
  "not-isolated": "このブラウザでは、Node の実行環境を動かせません",
  "unsupported-engine": "このブラウザは、Node の実行環境に必要な機能（JSPI）に対応していません",
  timeout: "実行環境の起動が 30 秒で終わりませんでした",
  failed: "実行環境を起動できませんでした",
};

/** 実行環境を起動できなかった理由と、対応するブラウザの文。端末とプレビューのペインに出す。 */
export const bootFailureMessage = (reason: BootFailureReason) =>
  `${REASONS[reason]}。${SUPPORTED_BROWSERS}`;

/** 実行環境を動かせないブラウザの通知の内容。起動の時間切れと失敗では undefined を返す。 */
export const unsupportedNotice = (reason: BootFailureReason | undefined) =>
  reason === "not-isolated" || reason === "unsupported-engine"
    ? {
        label: "このブラウザでは実行できません",
        title: REASONS[reason],
        message: SUPPORTED_BROWSERS,
      }
    : undefined;

/** キーの列の「実行」で始めた実行環境の起動が、時間切れか失敗で終わったときの Toast の文。動かせないブラウザは通知が知らせるので、undefined を返す。 */
export const bootFailureToast = (reason: BootFailureReason | undefined) =>
  reason === "timeout" || reason === "failed"
    ? { title: REASONS[reason], message: SUPPORTED_BROWSERS }
    : undefined;

/** ファイルの一覧の、移す先を選ぶダイアログの testid。 */
export const MOVE_DIALOG_TEST_IDS = {
  moveDialog: "playground-code-file-move-dialog",
  moveConfirm: "playground-code-file-move-dialog-submit",
  moveCancel: "playground-code-file-move-dialog-cancel",
  moveTitle: "playground-code-file-move-dialog-title",
  moveTree: "playground-code-file-move-dialog-tree",
  moveError: "playground-code-file-move-dialog-error",
};

/** ファイルの一覧の、移す先を選ぶダイアログの構成要素の目印。 */
export const MOVE_DIALOG_MARKS = {
  moveDialog: { "data-element": "ダイアログ本体" },
  moveConfirm: { "data-element": "「移動する」ボタン", "data-kind": "操作" },
  moveCancel: { "data-element": "「やめる」ボタン", "data-kind": "操作" },
  moveTitle: { "data-element": "ダイアログ見出し" },
  moveTree: { "data-element": "移す先のディレクトリ一覧", "data-kind": "入力" },
  moveError: { "data-element": "移す先の誤りの文" },
} as const satisfies Record<string, ElementMark>;

/** 起動の進みの題。プレビューの代わりに出す。 */
export const BOOTING_TITLE = "Node の実行環境を起動しています";

/** 起動の段階の名前。上から順に進む。 */
export const STARTUP_STEPS = [
  "実行環境を起動する",
  "パッケージを用意する",
  "サーバーを起動する",
] as const;

/** 「パッケージを用意する」が進んでいる間の小さい文。 */
export const INSTALL_HINT = "npm install を実行しています。";

/** npm install を省いたときに「パッケージを用意する」に添える小さい文。 */
export const INSTALL_SKIPPED_HINT = "足すパッケージが無いので省いた";

/** 起動のコマンドを実行し、サーバーが待ち受けるのを待つ間の小さい文。 */
export const SERVER_STARTING_HINT = "開発サーバーを起動しています。";

/** サーバーが待ち受け、画面が出るのを待つ間の小さい文。 */
export const SCREEN_LOADING_HINT = "画面を読み込んでいます。";

/** 「実行」を待つ間の「サーバーを起動する」に添える小さい文。 */
export const WAITING_RUN_HINT = "「実行」を押すと始まる";

/** 画面が出る前に起動のコマンドが終わったか、始められなかったときの題。 */
export const SERVER_FAILED_TITLE = "サーバーが起動せずに終わりました";

/** 起動のコマンドが終わったときの本文。 */
export const SERVER_FAILED_MESSAGE =
  "ログで原因を確認し、ファイルを直してから、もう一度実行してください。直らないときは、「…」から「実行環境を再起動」を押してください。";

/** キーの列の「実行」を押したときの Toast の題。 */
export const RUN_STARTED_TITLE = "実行を始めました";

/** キーの列の「実行」が失敗したときの Toast の本文。題は SERVER_FAILED_TITLE である。 */
export const SERVER_FAILED_TOAST_MESSAGE = "「ログ」で原因を確認してください。";

/** 起動のコマンドを始められなかったときの本文。ログに行が無いので、ログの確認を勧めない。 */
export const SERVER_NOT_STARTED_MESSAGE = "もう一度実行してください。";

/** 起動が進んでいる間、プレビューの URL の欄に出す文。 */
export const URL_PREPARING = "準備中";

/** 起動の段階を知らせる実行環境で、起動の進みの本文にする文。 */
export const BOOT_STAGE_MESSAGES: Record<BootStage, string> = {
  disk: "ディスクを取得しています。",
  kernel: "カーネルを起動しています。",
};

/** 起動のコマンドを実行した後、ポートを待ち受けるまでにプレビューに出す文。 */
export const waitingServerLabel = (startup: Startup) =>
  startup.kind === "started" && startup.staged
    ? "開発サーバーを起動しています"
    : "サーバーの起動を待っています";

/** 自動の npm install が失敗したときの題。プレビューのペインと通知で使う。 */
export const INSTALL_FAILED_TITLE = "npm install が失敗しました";

/** 自動の npm install が失敗したときの、直し方の本文。プレビューのペインと通知で使う。 */
export const INSTALL_FAILED_MESSAGE =
  "ログで原因を確認し、ファイルを直してから、実行環境を再起動してください。";

/** 自動の npm install がパッケージを取得できずに失敗したときの題と本文。プレビューのペインと通知で使う。 */
export const INSTALL_FETCH_NOTICES: Record<FetchFailure, { title: string; message: string }> = {
  source: {
    title: "このパッケージは追加できません",
    message:
      "追加できるのは npm の registry にあるパッケージだけです。git や URL を指定した依存は取得できません。package.json に足した行を消してから、実行環境を再起動してください。",
  },
  registry: {
    title: "パッケージを取得できませんでした",
    message:
      "npm の registry から取得できませんでした。ネットワークの接続を確認し、時間を置いてから、実行環境を再起動してください。",
  },
};

/** 自動の npm install を待つ時間の上限（ms）。INSTALL_TIMEOUT_MESSAGE の秒数と合わせる。 */
export const INSTALL_TIMEOUT_MS = 180_000;

/** 自動の npm install が INSTALL_TIMEOUT_MS で終わらず止めたときの題。プレビューのペインと通知で使う。 */
export const INSTALL_TIMEOUT_TITLE = "npm install が終わりませんでした";

/** INSTALL_TIMEOUT_TITLE と同じ場所に出す本文。 */
export const INSTALL_TIMEOUT_MESSAGE =
  "180 秒待っても終わらないので、止めました。編集した内容は残っています。package.json に依存を足した場合は、足した行を消してから、実行環境を再起動してください。";

/** ターミナルの npm がパッケージを取得できずに失敗したときに、Toast で出す題と本文。 */
export const TERMINAL_FETCH_NOTICES: Record<FetchFailure, { title: string; message: string }> = {
  source: {
    title: "パッケージは追加できませんでした",
    message:
      "追加できるのは npm の registry にあるパッケージだけです。git や URL を指定した依存は取得できません。",
  },
  registry: {
    title: "パッケージを取得できませんでした",
    message:
      "npm の registry から取得できませんでした。ネットワークの接続を確認し、時間を置いてから、もう一度実行してください。サンプルが起動しなくなったときは、「…」から「実行環境を再起動」を押してください。",
  },
};

/** 実行環境を起動していない間に、プレビューの代わりに出す題。 */
export const NOT_STARTED_TITLE = "まだ実行していません";

/** 実行環境を起動していない間に、プレビューの代わりに出す本文。 */
export const NOT_STARTED_MESSAGE = "「実行」を押すと、実行環境を起動してプレビューを表示します。";

/** 記事の枠で実行環境を起動する前に、端末のペインに出す案内。 */
export const TERMINAL_IDLE_HINT = "文字を入力すると、実行環境を起動します。";

/** 依存がそろい、実行を待つ間に、プレビューの代わりに出す題。 */
export const WAITING_RUN_TITLE = "実行を押すと、開発サーバーを起動します";

/** プレビューの iframe の読み込みを待つ時間（ms）。PREVIEW_TIMEOUT_MESSAGE の秒数と合わせる。 */
export const PREVIEW_TIMEOUT_MS = 30_000;

/** プレビューが PREVIEW_TIMEOUT_MS までに読み込まれなかったときの本文。 */
export const PREVIEW_TIMEOUT_MESSAGE = `プレビューが 30 秒で読み込まれませんでした。${SUPPORTED_BROWSERS}`;

/** ログに足す、自動で実行したコマンドが 0 でない終了コードで終わったことの行。 */
export const commandFailedLine = (command: string, code: number) =>
  `${command} が終了コード ${code} で終わりました。`;

/** SQL のペインの入力欄の、最初の SQL。 */
export const SQL_PANE_QUERY = "-- Node のコードと同じ DB に、SQL を実行します\nselect now();\n";

/** SQL のパネルがトランザクションを開いたままのときに出す案内。Node のコードの接続は、上限なしで待つ (docs/adr/shared-pglite.md)。 */
export const SQL_TRANSACTION_HINT =
  "COMMIT を実行するまで、変更は確定しません。確定するまで、Node のコードからの DB 接続は待機します。";

/** 下のパネルを畳んでいる間に届いたエラーの件数の文。 */
export const errorCountLabel = (count: number) => `エラー ${count} 件`;

/** 下のパネルのネットワークのタブの文。記録があれば件数を添える。 */
export const httpTabLabel = (count: number) =>
  count === 0 ? "ネットワーク" : `ネットワーク（${count}）`;

/** 補助のキーの「貼り付け」で、クリップボードの文字を読めなかったときの文。 */
export const pasteFailedMessage = "貼り付けられませんでした";

/** ターミナルの Tab をシェルに送らずに外へ移る方法。キーは、terminal-keys.logic.ts の切り替えのキーと同じにする。 */
export const terminalLeaveHint = (mac: boolean) =>
  `${mac ? "Shift+Alt+M" : "Ctrl+M"} のあと Tab で外へ移れます`;

/** 文字の面の使い方の文。 */
export const terminalTextHint = "長押しで文字を選び、コピーできます";

/** プレビューのペインの、上の帯の testid。起動を待つ間のペインと同じにする。 */
export const PREVIEW_BAR_TEST_IDS = {
  reload: "playground-code-reload",
  url: "playground-code-url",
};

/** プレビューのペインの、上の帯の構成要素の目印。起動を待つ間のペインと同じにする。 */
export const PREVIEW_BAR_MARKS = {
  reload: { "data-element": "「再読み込み」ボタン", "data-kind": "操作" },
  url: { "data-element": "URL の入力欄", "data-kind": "入力" },
} as const satisfies Record<string, ElementMark>;

/** 保存に失敗したときの本文。保存の状態のヘルプと通知で共有する。 */
export const SAVE_FAILED_DETAIL = "「保存」を押して、もう一度試してください。";

/** このブラウザでは保存できないときの本文。保存の状態のヘルプと通知で共有する。 */
export const SAVE_CANNOT_DETAIL =
  "このブラウザでは保存できません。変更はこのタブを閉じると消えます。";

/** 上限を超えて保存していないときの本文。保存の状態のヘルプと通知で共有する。 */
export const SAVE_OVER_LIMIT_DETAIL = `ファイルが ${SAVE_LIMIT.files.toLocaleString("en-US")} 個か ${SAVE_LIMIT.bytes / BYTES_PER_MB} MB を超えたため、自動保存を停止しています。この後の変更はタブを閉じると消えます。`;

/** 保存の状態のヘルプの説明に、1 項目ずつ出す文。 */
export const SAVE_HELP_LINES = [
  "ファイルを編集すると、このブラウザに自動で保存します。自動保存されるまでの間は「未保存」と表示し、「保存」を押すとすぐに保存します。",
  `「保存できませんでした」: ${SAVE_FAILED_DETAIL}`,
  `「保存できません」: ${SAVE_CANNOT_DETAIL}`,
  `「保存していません」: ${SAVE_OVER_LIMIT_DETAIL}${OTHER_TAB_HELP_DETAIL}`,
] as const;

/** 「初期の状態に戻す」の確認の文。DB を使うプロジェクトでは、DB と SQL の入力欄も戻ることを書く。 */
export const resetConfirmMessage = (database: boolean) =>
  database
    ? "保存したファイル、DB、入力欄の SQL を消し、記事の初期状態に戻します。"
    : "保存したファイルを消し、記事の初期状態に戻します。";

/** タブが読み込み直されたことを知らせる通知の題。 */
export const RELOAD_NOTICE_TITLE = "メモリ不足で再読み込みしました";

/** 読み込み直しの知らせの本文。restored は保存したファイルが残っていたとき、missing は残っていなかったか、保存の領域を読めなかったときである。 */
export const reloadNoticeMessage = (notice: "restored" | "missing") =>
  notice === "restored"
    ? "保存したファイルは残っています。node_modules、ログ、動いていたサーバーは消えました。"
    : "保存したファイルは残っていませんでした。node_modules、ログ、動いていたサーバーも消えました。";

export const FAILED_EDITS_TITLE = "一部の変更を反映できませんでした";

/** 確定待ちの間の書き換えを当てられなかったときの知らせの本文。paths は 1 件以上で、最初の 1 件の名前を出す。 */
export const failedEditsMessage = (paths: readonly string[]) =>
  `初期の状態に戻している間の「${paths[0]}」${
    paths.length > 1 ? `ほか ${paths.length - 1} 件` : ""
  }の変更は、反映されていません。内容を確かめて、もう一度操作してください。`;

/** 前のファイル操作が終わっていない間に、パスの重なる構造の操作を断ったときに出す文。 */
export const PREVIOUS_EDIT_PENDING_MESSAGE =
  "前のファイル操作が終わっていないため、まだ変えられません。少し待ってから、もう一度試してください。終わらないときは、「実行環境を再起動」を押してください。";

/** 起動し直しの読み込みの間に、構造の操作を断ったときに出す文。 */
export const RESTART_READING_MESSAGE =
  "再起動するためにファイルを読み込んでいるので、まだ変えられません。少し待ってから、もう一度試してください。";
