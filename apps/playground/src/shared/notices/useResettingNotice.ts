import { useToast } from "@fukuemon/ui";

import type { PendingResetState } from "../store/pending-reset";
import type { WritableStore } from "../store/store";

/** 確定待ちの状態ごとの、出している知らせを消す操作。呼ぶ側が複数でも、1 件だけを出す。 */
const shown = new WeakMap<WritableStore<PendingResetState>, () => void>();

/** 出している知らせを消してから show で出し直し、state が committing でなくなったら消す。 */
function replaceShown(state: WritableStore<PendingResetState>, show: () => () => void): void {
  shown.get(state)?.();
  const dismiss = show();
  // constraint: 知らせは、呼んだコンポーネントが作り直されても残るので、消すのもコンポーネントに頼らない
  const unsubscribe = state.subscribe(() => {
    if (state.getSnapshot() === "committing") return;
    close();
  });
  const close = () => {
    unsubscribe();
    shown.delete(state);
    dismiss();
  };
  shown.set(state, close);
}

/**
 * 操作をやめる前に呼ぶ。確定の途中なら、「初期の状態に戻しています」の知らせを出し、戻し終えたら消す。
 * ほかの状態と state が無いときは何もしない。
 *
 * @param state - 確定待ちの状態
 * @returns 知らせを出す関数
 */
export function useResettingNotice(
  state: WritableStore<PendingResetState> | undefined,
): () => void {
  const { show } = useToast();
  return () => {
    if (state?.getSnapshot() !== "committing") return;
    replaceShown(state, () =>
      show({
        title: "初期の状態に戻しています",
        message: "終わってから、もう一度操作してください。",
        tone: "warning",
        urgency: "status",
        testId: "playground-code-resetting",
      }),
    );
  };
}
