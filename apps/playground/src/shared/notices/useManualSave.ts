import { type ToastFailureAction, useToast } from "@fukuemon/ui";
import { useEffect, useRef, useState } from "react";

import type { ManualSave } from "../lib/manual-save";

/** 保存のボタンに完了の印を出す時間（ms）。 */
export const SAVE_DONE_MS = 2_000;

export type ManualSaveOutcome = ManualSave & {
  /** 保存の通知が新しく出ず、ここで読み上げる必要があるときの文。 */
  failure?:
    | { title: string; message: string; id?: string; action?: ToastFailureAction }
    | undefined;
};

/** 手動の保存を呼び、結果を知らせる。保存の途中に重ねて呼んだ分は捨てる。done は完了の印を出す間 true である。 */
export function useManualSave(save: () => Promise<ManualSaveOutcome>) {
  const { show } = useToast();
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const run = () => {
    if (saving.current) return;
    saving.current = true;
    clearTimeout(timer.current);
    setDone(false);
    void save()
      .then((outcome) => {
        if (outcome.result !== "saved") {
          if (outcome.failure) show({ ...outcome.failure, tone: "danger", urgency: "alert" });
          return;
        }
        setDone(true);
        timer.current = setTimeout(() => setDone(false), SAVE_DONE_MS);
        show({
          title: outcome.reruns ? "保存しました。実行し直します" : "保存しました",
          tone: "success",
          urgency: "status",
          testId: "playground-code-save-toast",
        });
      })
      .catch((error: unknown) => {
        console.error("保存できない", error);
      })
      .finally(() => {
        saving.current = false;
      });
  };

  return { save: run, done };
}
