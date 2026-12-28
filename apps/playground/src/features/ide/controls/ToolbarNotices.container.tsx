import { useNoticeWhile, useToastWhile } from "../../../shared/notices/useNotices";
import {
  BOOT_NOTICES,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  INSTALL_WARNING_MESSAGE,
  INSTALL_WARNING_TITLE,
  RELOAD_NOTICE_TITLE,
  SAVE_CANNOT_DETAIL,
  SAVE_FAILED_DETAIL,
  SAVE_OVER_LIMIT_DETAIL,
  reloadNoticeMessage,
} from "../session/messages.logic";
import type { ReloadNotice, SessionBootNotice } from "../session/session-state.logic";

/** 保存の通知の題と本文。保存できているか、上の帯の保存状態に任せるときは undefined を返す。 */
export function saveAlertNotice({
  hidden,
  canSave,
  installing,
  overLimit,
  saveFailed,
}: {
  /** 保存の状態を画面に出さないときは true にする。 */
  hidden: boolean;
  canSave: boolean;
  installing: boolean;
  overLimit: boolean;
  saveFailed: boolean;
}): { title: string; message: string } | undefined {
  if (hidden) return undefined;
  if (!canSave) return { title: "保存できません", message: SAVE_CANNOT_DETAIL };
  if (installing) return undefined;
  if (overLimit) return { title: "保存していません", message: SAVE_OVER_LIMIT_DETAIL };
  if (saveFailed) return { title: "保存できませんでした", message: SAVE_FAILED_DETAIL };
  return undefined;
}

/** ページのヘッダの状態を、Toast と「今の状態」の通知にする。配置が替わっても作り直されない場所で呼ぶ。 */
export function useToolbarNotices({
  saveAlert,
  reloadNotice,
  installWarning,
  bootNotice,
  installFailed,
  restartReadFailed,
  commandFailed,
  resetFailed,
  versionChanged,
  onRestart,
  onShowLog,
  onResetRequest,
  onSave,
}: {
  saveAlert: { title: string; message: string } | undefined;
  reloadNotice: ReloadNotice | undefined;
  installWarning: boolean;
  bootNotice?: SessionBootNotice | undefined;
  installFailed: boolean;
  restartReadFailed: boolean;
  commandFailed: boolean;
  resetFailed: boolean;
  versionChanged: boolean;
  /** 「実行環境を起動し直す」を押したときに呼ぶ。 */
  onRestart: () => void;
  /** 「ログを見る」を押したときに呼ぶ。 */
  onShowLog: () => void;
  /** 「初期の状態に戻す」を押したときに呼ぶ。 */
  onResetRequest: () => void;
  /** 保存の失敗の通知の「保存」を押したときに呼ぶ。 */
  onSave: () => void;
}): void {
  const isReset = bootNotice === "packages-reset" || bootNotice === "packages-reset-after-failure";
  const notPersisted =
    bootNotice === "not-persisted" ||
    bootNotice === "not-persisted-previous" ||
    bootNotice === "not-persisted-browser"
      ? BOOT_NOTICES[bootNotice]
      : undefined;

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
    installWarning
      ? {
          title: INSTALL_WARNING_TITLE,
          message: INSTALL_WARNING_MESSAGE,
          tone: "warning",
          urgency: "status",
          testId: "playground-code-install-warning",
          mark: { "data-element": "install の前の注意" },
        }
      : undefined,
  );
  useToastWhile(
    isReset
      ? {
          title: BOOT_NOTICES[bootNotice].title,
          message: BOOT_NOTICES[bootNotice].message,
          tone: BOOT_NOTICES[bootNotice].tone,
          urgency: "status",
          testId: "playground-code-packages-reset",
        }
      : undefined,
  );
  useToastWhile(
    resetFailed
      ? {
          title: "初期の状態に戻せませんでした",
          message: "保存したファイルを削除できませんでした。ファイルは前のままです。",
          tone: "danger",
          urgency: "alert",
        }
      : undefined,
  );

  useNoticeWhile(
    "save",
    saveAlert && {
      kind: "danger",
      label: saveAlert.title,
      title: saveAlert.title,
      message: saveAlert.message,
      // constraint: 上限の超過と保存できないブラウザは、もう一度保存しても通らない
      ...(saveAlert.title === "保存できませんでした" && {
        action: { label: "保存", onAction: onSave },
      }),
    },
    { toast: true },
  );
  useNoticeWhile(
    "install-failed",
    installFailed
      ? {
          kind: "danger",
          label: INSTALL_FAILED_TITLE,
          title: INSTALL_FAILED_TITLE,
          message: INSTALL_FAILED_MESSAGE,
          action: { label: "ログを見る", onAction: onShowLog },
        }
      : undefined,
  );
  useNoticeWhile(
    "command-failed",
    commandFailed
      ? {
          kind: "danger",
          label: "起動できませんでした",
          title: "起動コマンドを実行できませんでした",
          message:
            "実行環境が停止している可能性があります。起動し直してから、もう一度実行してください。",
          action: { label: "実行環境を起動し直す", onAction: onRestart },
        }
      : undefined,
  );
  useNoticeWhile(
    "restart-read-failed",
    restartReadFailed
      ? {
          kind: "warning",
          label: "ファイルを確認",
          title: "作業ディレクトリを読み込めませんでした",
          message: "起動し直す直前の変更が残っていないことがあります。ファイルを確認してください。",
        }
      : undefined,
  );
  useNoticeWhile(
    "not-persisted",
    notPersisted && {
      kind: notPersisted.tone,
      label: "パッケージは残りません",
      title: notPersisted.title,
      message: notPersisted.message,
    },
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
