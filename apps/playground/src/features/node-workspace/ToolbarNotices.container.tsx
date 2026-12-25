import type { BootNotice } from "@fukuemon/node-runtime";

import { useAnnounceWhen, useToastWhile } from "../../shared/notices/useNotices";
import { StateBadge } from "../../shared/notices/StateBadge";
import {
  BOOT_NOTICES,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  INSTALL_WARNING_MESSAGE,
  INSTALL_WARNING_TITLE,
  RELOAD_NOTICE_TITLE,
  reloadNoticeMessage,
} from "./messages.logic";
import type { ReloadNotice } from "./session-state.logic";
import styles from "./ToolbarNotices.module.css";

const RESTART_READ_FAILED = {
  title: "作業ディレクトリを読めませんでした",
  message:
    "直前に変えたファイルは、起動し直した実行環境に無いことがあります。ファイルを確かめてから、続けてください。",
};

const COMMAND_FAILED = {
  title: "起動のコマンドを実行できませんでした",
  message:
    "実行環境が止まっているおそれがあります。「実行環境を起動し直す」を押してから、もう一度実行してください。",
};

/**
 * ページのヘッダの知らせ。読み込み直し、install の前の注意、追加のパッケージが消えたこと、初期の状態に戻せなかったことは Toast で出す。
 * npm install の失敗、初期ファイルの変更、作業ディレクトリを読めなかったこと、起動のコマンドの失敗、ディスクに保存できないことは、状態のバッジにする。
 */
export function ToolbarNotices({
  reloadNotice,
  installWarning,
  bootNotice,
  installFailed,
  versionChanged,
  restartReadFailed,
  commandFailed,
  resetFailed,
}: {
  reloadNotice: ReloadNotice | undefined;
  installWarning: boolean;
  bootNotice?: BootNotice | undefined;
  /** npm install の失敗のバッジを出すか。狭い配置でだけ出す。 */
  installFailed: boolean;
  versionChanged: boolean;
  restartReadFailed: boolean;
  commandFailed: boolean;
  resetFailed: boolean;
}) {
  const isReset = bootNotice === "packages-reset" || bootNotice === "packages-reset-after-failure";
  const notPersisted =
    bootNotice === "not-persisted" || bootNotice === "not-persisted-browser"
      ? BOOT_NOTICES[bootNotice]
      : undefined;

  useToastWhile(
    reloadNotice && {
      title: RELOAD_NOTICE_TITLE,
      message: reloadNoticeMessage(reloadNotice),
      tone: "warning",
      urgency: "status",
      testId: "playground-code-reload-notice",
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
          message: "保存したファイルを消せませんでした。ファイルは前のままです。",
          tone: "danger",
          urgency: "alert",
        }
      : undefined,
  );
  useAnnounceWhen(installFailed ? `${INSTALL_FAILED_TITLE} ${INSTALL_FAILED_MESSAGE}` : undefined);
  useAnnounceWhen(
    restartReadFailed ? `${RESTART_READ_FAILED.title} ${RESTART_READ_FAILED.message}` : undefined,
  );
  useAnnounceWhen(commandFailed ? `${COMMAND_FAILED.title} ${COMMAND_FAILED.message}` : undefined);

  if (!(installFailed || versionChanged || restartReadFailed || commandFailed || notPersisted))
    return null;
  return (
    <div className={styles["root"]}>
      {installFailed && (
        <StateBadge
          label="install 失敗"
          name="install-failed"
          title={INSTALL_FAILED_TITLE}
          tone="danger"
        >
          {INSTALL_FAILED_MESSAGE}
        </StateBadge>
      )}
      {commandFailed && (
        <StateBadge
          label="起動失敗"
          name="command-failed"
          title={COMMAND_FAILED.title}
          tone="danger"
        >
          {COMMAND_FAILED.message}
        </StateBadge>
      )}
      {restartReadFailed && (
        <StateBadge
          label="読込失敗"
          name="restart-read-failed"
          title={RESTART_READ_FAILED.title}
          tone="warning"
        >
          {RESTART_READ_FAILED.message}
        </StateBadge>
      )}
      {notPersisted && (
        <StateBadge
          label="未保存"
          name="not-persisted"
          title={notPersisted.title}
          tone={notPersisted.tone}
        >
          {notPersisted.message}
        </StateBadge>
      )}
      {versionChanged && (
        <StateBadge
          label="記事の変更"
          name="version-changed"
          title="記事の初期ファイルが変わりました"
          tone="info"
        >
          前に保存したファイルを開いています。記事の新しいファイルで始めるときは、「初期の状態に戻す」を押してください。
        </StateBadge>
      )}
    </div>
  );
}
