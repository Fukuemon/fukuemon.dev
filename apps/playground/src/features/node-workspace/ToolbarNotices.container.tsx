import type { Ref } from "react";

import { StateBadgeGroup, type StateBadgeItem } from "../../shared/notices/StateBadgeGroup";
import { useAnnounceWhen, useToastWhile } from "../../shared/notices/useNotices";
import {
  BOOT_NOTICES,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  INSTALL_WARNING_MESSAGE,
  INSTALL_WARNING_TITLE,
  RELOAD_NOTICE_TITLE,
  SAVE_CANNOT_DETAIL,
  SAVE_OVER_LIMIT_DETAIL,
  reloadNoticeMessage,
} from "./messages.logic";
import type { ReloadNotice, SessionBootNotice } from "./session-state.logic";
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

/** ページのヘッダが出す Toast と、状態バッジの読み上げ。配置が替わっても作り直されない場所で呼ぶ。 */
export function useToolbarNotices({
  reloadNotice,
  installWarning,
  bootNotice,
  installFailed,
  restartReadFailed,
  commandFailed,
  resetFailed,
}: {
  reloadNotice: ReloadNotice | undefined;
  installWarning: boolean;
  bootNotice?: SessionBootNotice | undefined;
  installFailed: boolean;
  restartReadFailed: boolean;
  commandFailed: boolean;
  resetFailed: boolean;
}): void {
  const isReset = bootNotice === "packages-reset" || bootNotice === "packages-reset-after-failure";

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
}

/** ページのヘッダに出す継続する状態のバッジ一覧を返す。 */
export function toolbarBadgeItems({
  bootNotice,
  installFailed,
  versionChanged,
  restartReadFailed,
  commandFailed,
}: {
  bootNotice?: SessionBootNotice | undefined;
  installFailed: boolean;
  versionChanged: boolean;
  restartReadFailed: boolean;
  commandFailed: boolean;
}): StateBadgeItem[] {
  const notPersisted =
    bootNotice === "not-persisted" ||
    bootNotice === "not-persisted-previous" ||
    bootNotice === "not-persisted-browser"
      ? BOOT_NOTICES[bootNotice]
      : undefined;
  const items: StateBadgeItem[] = [];
  if (installFailed) {
    items.push({
      name: "install-failed",
      tone: "danger",
      label: "install 失敗",
      title: INSTALL_FAILED_TITLE,
      children: INSTALL_FAILED_MESSAGE,
    });
  }
  if (commandFailed) {
    items.push({
      name: "command-failed",
      tone: "danger",
      label: "起動失敗",
      title: COMMAND_FAILED.title,
      children: COMMAND_FAILED.message,
    });
  }
  if (restartReadFailed) {
    items.push({
      name: "restart-read-failed",
      tone: "warning",
      label: "読込失敗",
      title: RESTART_READ_FAILED.title,
      children: RESTART_READ_FAILED.message,
    });
  }
  if (notPersisted) {
    items.push({
      name: "not-persisted",
      tone: notPersisted.tone,
      label: "未保存",
      title: notPersisted.title,
      children: notPersisted.message,
    });
  }
  if (versionChanged) {
    items.push({
      name: "version-changed",
      tone: "info",
      label: "記事の変更",
      title: "記事の初期ファイルが変わりました",
      children:
        "前に保存したファイルを開いています。記事の新しいファイルで始めるときは、「初期の状態に戻す」を押してください。",
    });
  }
  return items;
}

/** 保存の状態が「保存できません」「保存していません」のとき、まとめたバッジに含める失敗の項目を返す。 */
export function saveAlertBadgeItem({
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
}): StateBadgeItem | undefined {
  if (hidden) return undefined;
  if (!canSave) {
    return {
      name: "save-status",
      tone: "danger",
      label: "保存できません",
      title: "保存できません",
      children: SAVE_CANNOT_DETAIL,
    };
  }
  if (installing) return undefined;
  if (overLimit) {
    return {
      name: "save-status",
      tone: "danger",
      label: "保存していません",
      title: "保存していません",
      children: SAVE_OVER_LIMIT_DETAIL,
    };
  }
  if (saveFailed) {
    return {
      name: "save-status",
      tone: "danger",
      label: "保存できません",
      title: "保存できません",
      children: SAVE_CANNOT_DETAIL,
    };
  }
  return undefined;
}

/** ページのヘッダの状態バッジの領域。収まらないときは 1 つのまとめたバッジにする。 */
export function ToolbarNotices({
  items,
  collapsed,
  rootRef,
  onSummaryOpenChange,
}: {
  items: readonly StateBadgeItem[];
  collapsed: boolean;
  rootRef?: Ref<HTMLDivElement> | undefined;
  onSummaryOpenChange?: ((isOpen: boolean, focusedTrigger?: boolean) => void) | undefined;
}) {
  if (items.length === 0) return null;
  return (
    <div className={styles["root"]} ref={rootRef}>
      <StateBadgeGroup
        align="end"
        collapsed={collapsed}
        items={items}
        onSummaryOpenChange={onSummaryOpenChange}
        summaryName="toolbar-summary"
      />
    </div>
  );
}
