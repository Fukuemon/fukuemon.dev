import { Button } from "@fukuemon/ui";

import { useStore } from "../../../shared/store/useStore";
import type { NodeSession } from "../session/session.adapter";

/** Node の実行環境を起動し直すボタン。起動し直すと、今のファイルに合わせて npm install を実行するか省くかを判定し直す。 */
export function RestartButton({ session }: { session: NodeSession }) {
  const busy = useStore(session.busy);
  return (
    <Button
      data-element="「実行環境を起動し直す」ボタン"
      data-kind="操作"
      data-testid="playground-code-restart"
      disabled={busy}
      isLoading={busy}
      onClick={() => void session.restart()}
      size="XS"
      variant="secondary"
    >
      実行環境を起動し直す
    </Button>
  );
}
