import { Loading, Notice } from "@fukuemon/ui";

import {
  BOOT_STAGE_MESSAGES,
  BOOTING_TITLE,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  NOT_STARTED_MESSAGE,
  NOT_STARTED_TITLE,
  WAITING_RUN_MESSAGE,
  WAITING_RUN_TITLE,
  bootingMessage,
} from "../session/messages.logic";
import type { Startup } from "../session/session-state.logic";
import styles from "./StartupMessage.module.css";

/** サーバーが待ち受けるまで、プレビューの代わりに出す、起動前・起動の進み・実行待ちの案内。started のときは undefined を返す。 */
export function StartupMessage({ startup }: { startup: Startup }) {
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
          <Loading density="compact" label={BOOTING_TITLE} />
          <p className={styles["hint"]}>
            {startup.stage ? BOOT_STAGE_MESSAGES[startup.stage] : bootingMessage(startup.autoStart)}
          </p>
        </div>
      );
    case "install-failed":
      return (
        <div
          className={styles["notice"]}
          data-element="起動の進み"
          data-testid="playground-code-booting"
        >
          <Notice density="compact" title={INSTALL_FAILED_TITLE} tone="danger">
            {INSTALL_FAILED_MESSAGE}
          </Notice>
        </div>
      );
    case "waiting-run":
      return (
        <div
          className={styles["notice"]}
          data-element="実行待ちの案内"
          data-testid="playground-code-waiting-run"
        >
          <Notice density="compact" title={WAITING_RUN_TITLE}>
            {WAITING_RUN_MESSAGE}
          </Notice>
        </div>
      );
    case "started":
      return undefined;
  }
}
