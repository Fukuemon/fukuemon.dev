import type { PendingReset } from "./pending-reset";

/**
 * 確定待ちと確定の途中を終わらせる。確定待ちは確定し、ほかの呼び出しの確定は終わるまで待つ。
 *
 * @returns settled は確定待ちが残っていない、dirty は確認のダイアログを出した、failed は消せなかった
 */
export async function settlePendingReset(
  pending: PendingReset,
): Promise<"settled" | "dirty" | "failed"> {
  for (;;) {
    const state = pending.state.getSnapshot();
    if (state === "none") return pending.confirmRequested.getSnapshot() ? "dirty" : "settled";
    if (state === "pending") {
      if (await pending.commit()) continue;
    } else {
      await new Promise<void>((resolve) => {
        const unsubscribe = pending.state.subscribe(() => {
          if (pending.state.getSnapshot() === "committing") return;
          unsubscribe();
          resolve();
        });
      });
    }
    if (pending.failed.getSnapshot()) return "failed";
  }
}
