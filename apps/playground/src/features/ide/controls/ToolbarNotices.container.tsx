import type { BootFailureReason } from "@fukuemon/node-runtime";

import { useNoticeWhile, useToastWhile } from "../../../shared/notices/useNotices";
import {
  BOOT_NOTICES,
  FAILED_EDITS_TITLE,
  failedEditsMessage,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  INSTALL_WARNING_MESSAGE,
  INSTALL_WARNING_TITLE,
  RELOAD_NOTICE_TITLE,
  reloadNoticeMessage,
  unsupportedNotice,
} from "../session/messages.logic";
import type { ReloadNotice, SessionBootNotice } from "../session/session-state.logic";
import type { RestartWarning } from "../session/session-state.logic";

/** ページのヘッダの状態を、Toast と「今の状態」の通知にする。配置が替わっても作り直されない場所で呼ぶ。 */
export function useToolbarNotices({
  saveAlert,
  reloadNotice,
  installWarning,
  bootNotice,
  installFailed,
  restartWarning,
  commandFailed,
  resetFailed,
  failedPaths,
  versionChanged,
  bootFailure,
  narrowWidth,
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
  restartWarning: RestartWarning | undefined;
  commandFailed: boolean;
  resetFailed: boolean;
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
}): void {
  const isReset = bootNotice === "packages-reset" || bootNotice === "packages-reset-after-failure";
  const notPersisted =
    bootNotice === "not-persisted" ||
    bootNotice === "not-persisted-previous" ||
    bootNotice === "not-persisted-browser"
      ? BOOT_NOTICES[bootNotice]
      : undefined;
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
  useNoticeWhile("unsupported-browser", unsupported && { kind: "danger", ...unsupported }, {
    toast: narrowWidth,
  });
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
            "実行環境が停止している可能性があります。再起動してから、もう一度実行してください。",
          action: { label: "実行環境を再起動", onAction: onRestart },
        }
      : undefined,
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
