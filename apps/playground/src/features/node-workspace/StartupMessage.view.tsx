import { Loading, Notice } from "@fukuemon/ui";

import {
  BOOTING_TITLE,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  WAITING_RUN_MESSAGE,
  WAITING_RUN_TITLE,
  bootingMessage,
} from "./messages.logic";
import type { Startup } from "./session-state.logic";

/** サーバーが待ち受けるまで、プレビューの代わりに出す、起動の進みと実行待ちの案内。started のときは undefined を返す。 */
export function StartupMessage({ startup }: { startup: Startup }) {
  switch (startup.kind) {
    case "installing":
      return (
        <div className="flex flex-col gap-1 p-3" data-testid="playground-code-booting">
          <Loading density="compact" label={BOOTING_TITLE} />
          <p className="text-compact text-text-secondary">{bootingMessage(startup.autoStart)}</p>
        </div>
      );
    case "install-failed":
      return (
        <div className="p-3" data-testid="playground-code-booting">
          <Notice density="compact" isAlert title={INSTALL_FAILED_TITLE} tone="danger">
            {INSTALL_FAILED_MESSAGE}
          </Notice>
        </div>
      );
    case "waiting-run":
      return (
        <div className="p-3" data-testid="playground-code-waiting-run">
          <Notice density="compact" title={WAITING_RUN_TITLE}>
            {WAITING_RUN_MESSAGE}
          </Notice>
        </div>
      );
    case "started":
      return undefined;
  }
}
