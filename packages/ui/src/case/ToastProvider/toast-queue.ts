import type { LiveUrgency } from "../../base/LiveRegion/LiveRegion";
import type { ToastTone, ToastUndoAction } from "../../base/Toast/Toast";

/** `show` に渡す知らせ。urgency は読み上げの緊急度で、失敗は alert、それ以外は status にする。 */
export type ToastOptions = {
  title: string;
  message?: string | undefined;
  tone?: ToastTone | undefined;
  urgency: LiveUrgency;
  /** 知らせの枠を囲む要素の `data-testid`。 */
  testId?: string | undefined;
  /** 「取り消す」の操作。付くと 5 秒で消え、消えるまで別の通知で置き換えない。 */
  undo?: ToastUndoAction | undefined;
  /** 自動消去の時間が経過して消えたときに呼ぶ。 */
  onExpire?: (() => void) | undefined;
  /** 履歴や継続する状態との対応に使う任意の ID。 */
  id?: string | undefined;
};

/** 閉じるまで残る Toast（失敗・注意・お知らせで「取り消す」無し）。 */
export type PersistentToast = Readonly<{
  id: number;
  options: ToastOptions;
  durationMs: undefined;
}>;

/** 時間で消える Toast（完了、または「取り消す」付き）。 */
export type TimedToast = Readonly<{
  id: number;
  options: ToastOptions;
  durationMs: number;
}>;

/** 表示中または待機列に入る Toast。 */
export type ShownToast = PersistentToast | TimedToast;

/** 画面に表示している Toast と、完了や取り消しの後に戻る先の残す通知。 */
export type ActiveToastSlot =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "persistent"; current: PersistentToast }>
  | Readonly<{ kind: "timed"; current: TimedToast; returnTo: PersistentToast | undefined }>;

/** Toast の表示と待機列の状態。 */
export type ToastQueueState = Readonly<{
  active: ActiveToastSlot;
  /** 「取り消す」付きの表示中に届いた通知を到着順に持つ待機列。 */
  queue: readonly ShownToast[];
}>;

/** Toast の状態へ渡す入力。 */
export type ToastQueueEvent =
  | Readonly<{ kind: "show"; entry: ShownToast }>
  | Readonly<{ kind: "finish-current"; reason: "expire" | "close" | "undo" }>
  | Readonly<{ kind: "remove-by-id"; id: number }>
  | Readonly<{ kind: "remove-by-notice-id"; noticeId: string }>
  | Readonly<{ kind: "dismiss-all" }>;

/** 状態遷移の後にタイマーへ行う操作。 */
export type ToastTimerEffect =
  | Readonly<{ kind: "keep" }>
  | Readonly<{ kind: "clear" }>
  | Readonly<{ kind: "start"; entry: TimedToast }>;

/** 状態遷移の後にフォーカスへ行う操作。 */
export type ToastFocusEffect = "none" | "restore-if-in-toast" | "restore-always";

/** 1 回の状態遷移の結果と、状態・タイマー・フォーカスの更新後に実行する作用。 */
export type ToastQueueTransition = Readonly<{
  state: ToastQueueState;
  currentChanged: boolean;
  timer: ToastTimerEffect;
  focus: ToastFocusEffect;
  recordHistory: ShownToast | undefined;
  callback: (() => void) | undefined;
}>;

/** 初期の空の状態。 */
export const EMPTY_TOAST_QUEUE_STATE: ToastQueueState = {
  active: { kind: "idle" },
  queue: [],
};

const isUndoToast = (entry: ShownToast): boolean => entry.options.undo !== undefined;

/**
 * 状態から現在表示中の Toast を取り出す。
 *
 * @param state - Toast の表示と待機列の状態
 * @returns 表示中の Toast、または非表示時は `undefined`
 */
export function activeToastOf(state: ToastQueueState): ShownToast | undefined {
  switch (state.active.kind) {
    case "idle":
      return undefined;
    case "persistent":
    case "timed":
      return state.active.current;
  }
}

const timerEffectForActive = (active: ActiveToastSlot): ToastTimerEffect => {
  switch (active.kind) {
    case "idle":
    case "persistent":
      return { kind: "clear" };
    case "timed":
      return { kind: "start", entry: active.current };
  }
};

/**
 * 「取り消す」付きが出ていない状態へ通知を 1 件適用する。
 * 失敗・注意・お知らせどうしの置き換え（A1）、待機列の完了の扱い（U1・U2）はここを通る。
 */
const applyShowToSlot = (active: ActiveToastSlot, entry: ShownToast): ActiveToastSlot => {
  if (entry.durationMs === undefined) {
    // constraint: 残す通知どうしの差し替え（A1）は、答えが届くまで今の動きのまま置き換える
    return { kind: "persistent", current: entry };
  }
  switch (active.kind) {
    case "idle":
      return { kind: "timed", current: entry, returnTo: undefined };
    case "persistent":
      return { kind: "timed", current: entry, returnTo: active.current };
    case "timed":
      // constraint: 表示中の完了は別の時間付き Toast が来たら捨て、残す通知の戻り先だけを引き継ぐ
      return { kind: "timed", current: entry, returnTo: active.returnTo };
  }
};

/**
 * 現在の Toast が終わった後に、戻る先の残す通知と待機列から次の状態を決める。
 * 待機列は `show` と同じ規則で先頭から 1 件ずつ適用し、「取り消す」付きが現在になった時点で止める。
 */
const resolveAfterCurrentRemoved = (
  active: Exclude<ActiveToastSlot, { kind: "idle" }>,
  queue: readonly ShownToast[],
): ToastQueueState => {
  let nextActive: ActiveToastSlot =
    active.kind === "timed" && active.returnTo !== undefined
      ? { kind: "persistent", current: active.returnTo }
      : { kind: "idle" };

  for (let index = 0; index < queue.length; index += 1) {
    const queued = queue[index];
    if (queued === undefined) continue;
    nextActive = applyShowToSlot(nextActive, queued);
    if (nextActive.kind === "timed" && isUndoToast(nextActive.current)) {
      return { active: nextActive, queue: queue.slice(index + 1) };
    }
  }
  return { active: nextActive, queue: [] };
};

const noOpTransition = (state: ToastQueueState): ToastQueueTransition => ({
  state,
  currentChanged: false,
  timer: { kind: "keep" },
  focus: "none",
  recordHistory: undefined,
  callback: undefined,
});

/**
 * Toast の表示・待機列の状態遷移と、後で実行するタイマー・フォーカス・コールバックの作用を純粋に計算する。
 *
 * @param state - 現在の状態
 * @param event - 発生した入力
 * @returns 次の状態と実行すべき作用
 */
export function transitionToastQueue(
  state: ToastQueueState,
  event: ToastQueueEvent,
): ToastQueueTransition {
  switch (event.kind) {
    case "show": {
      if (state.active.kind === "timed" && isUndoToast(state.active.current)) {
        return {
          state: { active: state.active, queue: [...state.queue, event.entry] },
          currentChanged: false,
          timer: { kind: "keep" },
          focus: "none",
          recordHistory: undefined,
          callback: undefined,
        };
      }
      const nextActive = applyShowToSlot(state.active, event.entry);
      // constraint: 差し替え時のフォーカス移動（U3）は答えが届くまで動かさない
      return {
        state: { active: nextActive, queue: state.queue },
        currentChanged: true,
        timer: timerEffectForActive(nextActive),
        focus: "none",
        recordHistory: undefined,
        callback: undefined,
      };
    }

    case "finish-current": {
      if (state.active.kind === "idle") return noOpTransition(state);
      const finished = state.active.current;
      const nextState = resolveAfterCurrentRemoved(state.active, state.queue);
      const callback =
        event.reason === "expire"
          ? finished.options.onExpire
          : event.reason === "undo"
            ? finished.options.undo?.onAction
            : undefined;
      return {
        state: nextState,
        currentChanged: true,
        timer: timerEffectForActive(nextState.active),
        focus: event.reason === "close" ? "restore-always" : "restore-if-in-toast",
        recordHistory: event.reason === "close" ? finished : undefined,
        callback,
      };
    }

    case "remove-by-id": {
      if (state.queue.some((item) => item.id === event.id)) {
        return {
          state: {
            active: state.active,
            queue: state.queue.filter((item) => item.id !== event.id),
          },
          currentChanged: false,
          timer: { kind: "keep" },
          focus: "none",
          recordHistory: undefined,
          callback: undefined,
        };
      }
      if (state.active.kind === "timed" && state.active.returnTo?.id === event.id) {
        return {
          state: {
            active: { kind: "timed", current: state.active.current, returnTo: undefined },
            queue: state.queue,
          },
          currentChanged: false,
          timer: { kind: "keep" },
          focus: "none",
          recordHistory: undefined,
          callback: undefined,
        };
      }
      if (state.active.kind === "idle" || state.active.current.id !== event.id) {
        return noOpTransition(state);
      }
      const nextState = resolveAfterCurrentRemoved(state.active, state.queue);
      return {
        state: nextState,
        currentChanged: true,
        timer: timerEffectForActive(nextState.active),
        focus: "restore-if-in-toast",
        recordHistory: undefined,
        callback: undefined,
      };
    }

    case "remove-by-notice-id": {
      const nextQueue = state.queue.filter((item) => item.options.id !== event.noticeId);
      const queueChanged = nextQueue.length !== state.queue.length;
      if (state.active.kind === "idle") {
        return queueChanged
          ? {
              state: { active: state.active, queue: nextQueue },
              currentChanged: false,
              timer: { kind: "keep" },
              focus: "none",
              recordHistory: undefined,
              callback: undefined,
            }
          : noOpTransition(state);
      }
      const cleanedActive: Exclude<ActiveToastSlot, { kind: "idle" }> =
        state.active.kind === "timed" && state.active.returnTo?.options.id === event.noticeId
          ? { kind: "timed", current: state.active.current, returnTo: undefined }
          : state.active;
      const returnToChanged = cleanedActive !== state.active;

      if (cleanedActive.current.options.id === event.noticeId) {
        const nextState = resolveAfterCurrentRemoved(cleanedActive, nextQueue);
        return {
          state: nextState,
          currentChanged: true,
          timer: timerEffectForActive(nextState.active),
          focus: "restore-if-in-toast",
          recordHistory: undefined,
          callback: undefined,
        };
      }
      if (queueChanged || returnToChanged) {
        return {
          state: { active: cleanedActive, queue: nextQueue },
          currentChanged: false,
          timer: { kind: "keep" },
          focus: "none",
          recordHistory: undefined,
          callback: undefined,
        };
      }
      return noOpTransition(state);
    }

    case "dismiss-all": {
      const hadActive = state.active.kind !== "idle";
      return {
        state: EMPTY_TOAST_QUEUE_STATE,
        currentChanged: hadActive,
        timer: { kind: "clear" },
        focus: "restore-if-in-toast",
        recordHistory: undefined,
        callback: undefined,
      };
    }
  }
}
