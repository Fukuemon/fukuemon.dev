import type { DatabaseStatus, Store } from "@fukuemon/sql-runtime";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import type { ResetFailure } from "../store/pending-reset";
import { isDatabaseUnavailable } from "./database-access.logic";

const unsubscribed = () => () => undefined;

/**
 * 別のタブが理由の「戻せなかった」を、このタブで DB を使えるようになったら forget で捨てる。ほかの理由の失敗は捨てない。
 * DB を持たない画面では status を省く。
 */
export function useForgetUnavailableFailure(
  status: Store<DatabaseStatus> | undefined,
  failure: ResetFailure | undefined,
  forget: () => void,
): void {
  const read = () => isDatabaseUnavailable(status?.getSnapshot());
  const unavailable = useSyncExternalStore(status?.subscribe ?? unsubscribed, read, read);
  const discard = useEffectEvent(forget);
  useEffect(() => {
    if (!unavailable && failure === "in-use") discard();
  }, [unavailable, failure]);
}
