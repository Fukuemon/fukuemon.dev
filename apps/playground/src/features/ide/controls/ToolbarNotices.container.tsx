import type { BootFailureReason } from "@fukuemon/node-runtime";

import { useNoticeWhile, useToastWhile } from "../../../shared/notices/useNotices";
import {
  FAILED_EDITS_TITLE,
  failedEditsMessage,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  INSTALL_FETCH_NOTICES,
  INSTALL_TIMEOUT_MESSAGE,
  INSTALL_TIMEOUT_TITLE,
  RELOAD_NOTICE_TITLE,
  TERMINAL_FETCH_NOTICES,
  reloadNoticeMessage,
  unsupportedNotice,
} from "../session/messages.logic";
import { OTHER_TAB_CHOOSE_LABEL, OTHER_TAB_NOTICE_TITLE } from "../../../shared/lib/other-tab";
import type { FetchFailure } from "../session/launch/fetch-failure.logic";
import type { ResetFailure } from "../../../shared/store/pending-reset";
import type { ReloadNotice } from "../session/session-state.logic";
import type { RestartWarning } from "../session/session-state.logic";

const RESET_FAILURE_MESSAGES: Record<ResetFailure, string> = {
  "in-use":
    "この教材の DB を別のタブで使っているため、消せません。ファイルと DB は前のままです。「このタブで使う」を押してから、もう一度「初期の状態に戻す」を押してください。",
  other: "保存したファイルを削除できませんでした。ファイルは前のままです。",
};

/** ページのヘッダの状態を、Toast と「今の状態」の通知にする。配置が替わっても作り直されない場所で呼ぶ。 */
export function useToolbarNotices({
  saveAlert,
  reloadNotice,
  terminalFetchFailures,
  terminalFetchFailureKind,
  installFailed,
  installFetchFailure,
  installTimedOut,
  restartWarning,
  commandFailed,
  runNoticed = false,
  resetFailure,
  failedPaths,
  versionChanged,
  bootFailure,
  narrowWidth,
  onRestart,
  onShowLog,
  onResetRequest,
  onSave,
  onChoose,
}: {
  saveAlert: { title: string; message: string; label?: string } | undefined;
  reloadNotice: ReloadNotice | undefined;
  terminalFetchFailures: number;
  terminalFetchFailureKind: FetchFailure | undefined;
  installFailed: boolean;
  installFetchFailure: FetchFailure | undefined;
  installTimedOut: boolean;
  restartWarning: RestartWarning | undefined;
  commandFailed: boolean;
  /** キーの列の「実行」で始めた今の実行を Toast で知らせている間 true にする。その実行の失敗の通知を Toast にも出す。npm install の時間切れは除く。 */
  runNoticed?: boolean;
  /** 初期の状態に戻せなかった理由。戻せたときと、戻していないときは undefined。 */
  resetFailure: ResetFailure | undefined;
  /** 確定待ちの間の書き換えのうち、当てられなかったもののパス。 */
  failedPaths: readonly string[];
  versionChanged: boolean;
  /** 実行環境を起動できなかった理由。 */
  bootFailure?: BootFailureReason | undefined;
  /** 狭い配置で、画面（記事の枠では枠）の幅が 48rem 未満のとき true にする。理由がペインのタブの中に隠れるので、Toast も出す。 */
  narrowWidth: boolean;
  /** 「実行環境を再起動」を押したときに呼ぶ。 */
  onRestart: () => void;
  /** 「ログを見る」を押したときに呼ぶ。 */
  onShowLog: () => void;
  /** 「初期の状態に戻す」を押したときに呼ぶ。 */
  onResetRequest: () => void;
  /** 保存の失敗の通知の「保存」を押したときに呼ぶ。 */
  onSave: () => void;
  /** 別のタブの保存の通知の「選ぶ」を押したときに呼ぶ。 */
  onChoose?: () => void;
}): void {
  const { title: installTitle, message: installMessage } = installTimedOut
    ? { title: INSTALL_TIMEOUT_TITLE, message: INSTALL_TIMEOUT_MESSAGE }
    : installFetchFailure
      ? INSTALL_FETCH_NOTICES[installFetchFailure]
      : { title: INSTALL_FAILED_TITLE, message: INSTALL_FAILED_MESSAGE };
  const unsupported = unsupportedNotice(bootFailure);

  useToastWhile(
    reloadNotice && {
      title: RELOAD_NOTICE_TITLE,
      message: reloadNoticeMessage(reloadNotice),
      tone: "warning",
      urgency: "status",
      testId: "playground-code-reload-notice",
      mark: { "data-element": "読み込み直しの知らせ" },
    },
  );
  useToastWhile(
    terminalFetchFailures > 0 && terminalFetchFailureKind
      ? {
          ...TERMINAL_FETCH_NOTICES[terminalFetchFailureKind],
          tone: "warning",
          urgency: "status",
          testId: "playground-code-terminal-install-offline",
          mark: { "data-element": "パッケージの追加の失敗の知らせ" },
        }
      : undefined,
    terminalFetchFailures,
  );
  useToastWhile(
    resetFailure
      ? {
          title: "初期の状態に戻せませんでした",
          message: RESET_FAILURE_MESSAGES[resetFailure],
          tone: "danger",
          urgency: "alert",
        }
      : undefined,
  );

  useToastWhile(
    failedPaths.length > 0
      ? {
          title: FAILED_EDITS_TITLE,
          message: failedEditsMessage(failedPaths),
          tone: "danger",
          urgency: "alert",
        }
      : undefined,
  );

  useNoticeWhile(
    "save",
    saveAlert && {
      kind: "danger",
      label: saveAlert.label ?? saveAlert.title,
      title: saveAlert.title,
      message: saveAlert.message,
      // constraint: 上限の超過と保存できないブラウザは、もう一度保存しても通らない
      ...(saveAlert.title === "保存できませんでした" && {
        action: { label: "保存", onAction: onSave },
      }),
      ...(saveAlert.title === OTHER_TAB_NOTICE_TITLE &&
        onChoose && { action: { label: OTHER_TAB_CHOOSE_LABEL, onAction: onChoose } }),
    },
    { toast: true, toastAction: saveAlert?.title === OTHER_TAB_NOTICE_TITLE },
  );
  useNoticeWhile("unsupported-browser", unsupported && { kind: "danger", ...unsupported }, {
    toast: narrowWidth || runNoticed,
  });
  useNoticeWhile(
    "install-failed",
    installFailed
      ? {
          kind: "danger",
          label: installTitle,
          title: installTitle,
          message: installMessage,
          action: { label: "ログを見る", onAction: onShowLog },
        }
      : undefined,
    { toast: runNoticed && !installTimedOut },
  );
  useNoticeWhile(
    "command-failed",
    commandFailed
      ? {
          kind: "danger",
          label: "起動できませんでした",
          title: "起動コマンドを実行できませんでした",
          message:
            "実行環境が停止している可能性があります。再起動してから、もう一度実行してください。",
          action: { label: "実行環境を再起動", onAction: onRestart },
        }
      : undefined,
    { toast: runNoticed },
  );
  useNoticeWhile(
    "restart-read-failed",
    restartWarning
      ? {
          kind: "warning",
          label: "ファイルを確認",
          title:
            restartWarning === "write-unfinished"
              ? "直前の変更の書き込みが終わりませんでした"
              : "作業ディレクトリを読み込めませんでした",
          message: "再起動する直前の変更が残っていないことがあります。ファイルを確認してください。",
        }
      : undefined,
  );
  useNoticeWhile(
    "version-changed",
    versionChanged
      ? {
          kind: "info",
          label: "記事のコードが更新されました",
          title: "記事のコードが新しくなりました",
          message:
            "前に保存したファイルを開いています。新しいコードで始めるときは、初期の状態に戻してください。",
          action: { label: "初期の状態に戻す", onAction: onResetRequest },
        }
      : undefined,
  );
}
