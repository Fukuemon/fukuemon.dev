import type { BootFailureReason } from "@fukuemon/node-runtime";
import { Button, Loading, Notice } from "@fukuemon/ui";

import {
  BOOTING_TITLE,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  INSTALL_FETCH_NOTICES,
  INSTALL_TIMEOUT_MESSAGE,
  INSTALL_TIMEOUT_TITLE,
  NOT_STARTED_MESSAGE,
  NOT_STARTED_TITLE,
  SERVER_FAILED_MESSAGE,
  SERVER_FAILED_TITLE,
  SERVER_NOT_STARTED_MESSAGE,
  WAITING_RUN_TITLE,
  bootFailureMessage,
} from "../session/messages.logic";
import type { ServerFailure, Startup } from "../session/session-state.logic";
import { StartupSteps } from "./StartupSteps.view";
import { STEP, startupSteps } from "./startup-steps.logic";
import styles from "./StartupMessage.module.css";

/** プレビューに画面が出るまで、代わりに出す、起動前・起動の段階・実行待ち・失敗の案内。 */
export function StartupMessage({
  startup,
  bootFailure,
  isBootFailureRead = false,
  serverFailure,
  listening = false,
  onRestart,
  busy = false,
}: {
  startup: Startup;
  /** 実行環境を起動できなかった理由。対応していないブラウザのときは渡さない。 */
  bootFailure?: BootFailureReason | undefined;
  /** 実行環境を起動できなかった理由を、Toast が読み終えたか。真のときは、ここでは読み上げない。 */
  isBootFailureRead?: boolean;
  serverFailure?: ServerFailure | undefined;
  /** サーバーが待ち受けているか。 */
  listening?: boolean;
  /** 「実行環境を再起動」を押したときに呼ぶ。byKeyboard はキーボードで押したか。渡さないときはボタンを出さない。 */
  onRestart?: ((byKeyboard: boolean) => void) | undefined;
  /** 起動し直しの途中か。真の間は「実行環境を再起動」を押せない。 */
  busy?: boolean;
}) {
  if (bootFailure !== undefined) {
    return (
      <div
        className={styles["notice"]}
        data-element="起動の進み"
        data-testid="playground-code-booting"
      >
        <Notice
          density="compact"
          isAlert={!isBootFailureRead}
          title="プレビューを開けません"
          tone="danger"
        >
          {bootFailureMessage(bootFailure)}
        </Notice>
        <StartupSteps steps={startupSteps(startup, { failedAt: STEP.boot })} />
      </div>
    );
  }
  switch (startup.kind) {
    case "idle":
      return (
        <div
          className={styles["notice"]}
          data-element="未実行の案内"
          data-testid="playground-code-not-started"
        >
          <Notice density="compact" title={NOT_STARTED_TITLE}>
            {NOT_STARTED_MESSAGE}
          </Notice>
        </div>
      );
    case "installing":
      return (
        <div
          className={styles["booting"]}
          data-element="起動の進み"
          data-testid="playground-code-booting"
        >
          <Loading density="compact" isAnnounced={false} label={BOOTING_TITLE} />
          <StartupSteps steps={startupSteps(startup)} />
        </div>
      );
    case "install-failed": {
      const { title, message } = startup.timedOut
        ? { title: INSTALL_TIMEOUT_TITLE, message: INSTALL_TIMEOUT_MESSAGE }
        : startup.fetchFailure
          ? INSTALL_FETCH_NOTICES[startup.fetchFailure]
          : { title: INSTALL_FAILED_TITLE, message: INSTALL_FAILED_MESSAGE };
      return (
        <div
          className={styles["notice"]}
          data-element="起動の進み"
          data-testid="playground-code-booting"
        >
          <Notice density="compact" title={title} tone="danger">
            {message}
          </Notice>
          {startup.timedOut && onRestart && (
            <Button
              data-element="「実行環境を再起動」ボタン"
              data-kind="操作"
              data-testid="playground-code-install-timeout-restart"
              disabled={busy}
              onClick={(event) => onRestart(event.currentTarget.matches(":focus-visible"))}
              size="S"
            >
              実行環境を再起動
            </Button>
          )}
          <StartupSteps steps={startupSteps(startup)} />
        </div>
      );
    }
    case "waiting-run":
      return (
        <div
          className={styles["notice"]}
          data-element="実行待ちの案内"
          data-testid="playground-code-waiting-run"
        >
          <p className={styles["title"]}>{WAITING_RUN_TITLE}</p>
          <StartupSteps steps={startupSteps(startup)} />
        </div>
      );
    case "started":
      return (
        <div
          className={styles[serverFailure ? "notice" : "booting"]}
          data-element="起動の進み"
          data-testid="playground-code-booting"
        >
          {serverFailure ? (
            <Notice density="compact" title={SERVER_FAILED_TITLE} tone="danger">
              {serverFailure.kind === "exited" ? SERVER_FAILED_MESSAGE : SERVER_NOT_STARTED_MESSAGE}
            </Notice>
          ) : (
            <Loading density="compact" isAnnounced={false} label={BOOTING_TITLE} />
          )}
          <StartupSteps
            steps={startupSteps(startup, {
              failedAt: serverFailure ? STEP.server : undefined,
              listening,
            })}
          />
        </div>
      );
  }
}
