import type { BootNotice } from "@fukuemon/node-runtime";
import { Notice } from "@fukuemon/ui";

import {
  BOOT_NOTICES,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  RELOAD_NOTICE_TITLE,
  reloadNoticeMessage,
} from "./messages.logic";
import type { ReloadNotice } from "./session-state.logic";

/**
 * ページのヘッダの下に並べる知らせ。読み込み直し、実行環境の起動の知らせ、npm install の失敗、初期ファイルの変更、作業ディレクトリを読めなかったこと、
 * 起動のコマンドの失敗、初期の状態に戻せなかったことを、この順に出す。知らせが無いときは、並びを className の :empty で隠す。
 */
export function ToolbarNotices({
  className,
  reloadNotice,
  bootNotice,
  installFailed,
  versionChanged,
  restartReadFailed,
  commandFailed,
  resetFailed,
}: {
  className: string | undefined;
  reloadNotice: ReloadNotice | undefined;
  bootNotice?: BootNotice | undefined;
  /** npm install の失敗を出すか。狭い配置でだけ、エディタの上にも出す。 */
  installFailed: boolean;
  versionChanged: boolean;
  restartReadFailed: boolean;
  commandFailed: boolean;
  resetFailed: boolean;
}) {
  return (
    <div className={className}>
      {reloadNotice && (
        <div data-testid="playground-code-reload-notice">
          <Notice density="compact" title={RELOAD_NOTICE_TITLE} tone="warning">
            {reloadNoticeMessage(reloadNotice)}
          </Notice>
        </div>
      )}
      {bootNotice && (
        <Notice
          density="compact"
          title={BOOT_NOTICES[bootNotice].title}
          tone={BOOT_NOTICES[bootNotice].tone}
        >
          {BOOT_NOTICES[bootNotice].message}
        </Notice>
      )}
      {installFailed && (
        <Notice density="compact" isAlert title={INSTALL_FAILED_TITLE} tone="danger">
          {INSTALL_FAILED_MESSAGE}
        </Notice>
      )}
      {versionChanged && (
        <Notice density="compact" title="記事の初期ファイルが変わりました">
          前に保存したファイルを開いています。記事の新しいファイルで始めるときは、「初期の状態に戻す」を押してください。
        </Notice>
      )}
      {restartReadFailed && (
        <Notice density="compact" isAlert title="作業ディレクトリを読めませんでした" tone="warning">
          直前に変えたファイルは、起動し直した実行環境に無いことがあります。ファイルを確かめてから、続けてください。
        </Notice>
      )}
      {commandFailed && (
        <Notice
          density="compact"
          isAlert
          title="起動のコマンドを実行できませんでした"
          tone="danger"
        >
          実行環境が止まっているおそれがあります。「実行環境を起動し直す」を押してから、もう一度実行してください。
        </Notice>
      )}
      {resetFailed && (
        <Notice density="compact" isAlert title="初期の状態に戻せませんでした" tone="danger">
          保存したファイルを消せませんでした。ファイルは前のままです。
        </Notice>
      )}
    </div>
  );
}
