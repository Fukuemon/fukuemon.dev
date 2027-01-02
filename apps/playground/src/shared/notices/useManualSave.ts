import { type ToastFailureAction, useToast } from "@fukuemon/ui";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { ManualSave } from "../lib/manual-save";
import type { Store } from "@fukuemon/sql-runtime";

/** 保存のボタンに完了の印を出す時間（ms）。 */
export const SAVE_DONE_MS = 2_000;

/** useManualSave に渡す save が返す、手動の保存の結末。 */
export type ManualSaveOutcome = ManualSave & {
  /** 保存の通知が新しく出ず、ここで読み上げる必要があるときの文。while を渡すと、その Store が true の間だけ出す。 */
  failure?:
    | {
        title: string;
        message: string;
        id?: string;
        action?: ToastFailureAction;
        while?: Store<boolean>;
      }
    | undefined;
};

const dismissWhenFalse = (during: Store<boolean>, dismiss: () => void) => {
  const stop = during.subscribe(() => {
    if (during.getSnapshot()) return;
    stop();
    dismiss();
  });
};

/**
 * 手動の保存を呼び、結果を知らせる。done は完了の印を出す間 true である。
 * 保存の途中に重ねて呼んだ分も save に渡すが、返り値は捨て、知らせと完了の印は最初の呼び出しだけが出す。
 * save には、知らせに置く操作から保存をやり直す関数を retry で渡す。
 * failure に while がある知らせは、その Store が false になると消す。
 * problems は、保存の失敗と上限の超過のように、保存の問題が続いている間 true になる Store である。
 * 操作を持たない失敗の知らせは、全部が false になるか、次に保存が通ると消す。unavailable の知らせは消さない。
 */
export function useManualSave(
  save: (retry: () => void) => Promise<ManualSaveOutcome>,
  problems: readonly Store<boolean>[],
) {
  const { show } = useToast();
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef(false);
  const failures = useRef<(() => void)[]>([]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const dismissFailures = () => {
    for (const dismiss of failures.current.splice(0)) dismiss();
  };
  const resolved = () => problems.every((problem) => !problem.getSnapshot());
  const isFailing = () => !resolved();
  const failing = useSyncExternalStore(
    (onChange) => {
      const unsubscribes = problems.map((problem) => problem.subscribe(onChange));
      return () => {
        for (const unsubscribe of unsubscribes) unsubscribe();
      };
    },
    isFailing,
    isFailing,
  );
  useEffect(() => {
    if (!failing) dismissFailures();
  }, [failing]);

  const showFailure = ({ result, failure }: ManualSaveOutcome) => {
    const transient = result !== "unavailable" && failure?.action === undefined;
    if (!failure || (transient && resolved())) return;
    const { while: during, ...options } = failure;
    if (during && !during.getSnapshot()) return;
    const dismiss = show({ ...options, tone: "danger", urgency: "alert" });
    if (transient) failures.current.push(dismiss);
    if (during) dismissWhenFalse(during, dismiss);
  };

  const notify = (outcome: ManualSaveOutcome) => {
    const { result, reruns } = outcome;
    if (result !== "saved") {
      showFailure(outcome);
      return;
    }
    dismissFailures();
    setDone(true);
    timer.current = setTimeout(() => setDone(false), SAVE_DONE_MS);
    show({
      title: reruns ? "保存しました。実行し直します" : "保存しました",
      tone: "success",
      urgency: "status",
      testId: "playground-code-save-toast",
    });
  };

  const run = function retry() {
    if (saving.current) {
      // constraint: 重ねて押した分の失敗は、最初の呼び出しが記録する
      void save(retry).catch(() => undefined);
      return;
    }
    saving.current = true;
    clearTimeout(timer.current);
    setDone(false);
    void save(retry)
      .then(notify)
      .catch((error: unknown) => {
        console.error("保存できない", error);
      })
      .finally(() => {
        saving.current = false;
      });
  };

  return { save: run, done };
}
