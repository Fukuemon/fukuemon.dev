import type { LiveUrgency } from "../../base/LiveRegion/LiveRegion";
import type { ToastFailureAction, ToastTone, ToastUndoAction } from "../../base/Toast/Toast";
import type { ElementMark } from "../../base/element-mark";

/** `show` に渡す知らせ。urgency は読み上げの緊急度で、失敗は alert、それ以外は status にする。 */
/**
 * 知らせの種類と操作ボタンの組み合わせ。復帰の操作（action）は、閉じるまで残る失敗の知らせだけに置ける。
 * 「取り消す」（undo）は、付くと 5 秒で消え、消えるまで別の通知で置き換えない。
 */
type ToastKind =
  | { tone?: ToastTone | undefined; undo?: ToastUndoAction | undefined; action?: undefined }
  | { tone: "danger"; action?: ToastFailureAction | undefined; undo?: undefined };

/** `show` に渡す知らせの内容。 */
export type ToastOptions = ToastKind & {
  title: string;
  message?: string | undefined;
  urgency: LiveUrgency;
  /** 知らせの枠を囲む要素の `data-testid`。 */
  testId?: string | undefined;
  /** `testId` と同じ要素に付ける、画面仕様書の構成要素の目印。「お知らせ」の面には付かない。 */
  mark?: ElementMark | undefined;
  /** 自動消去の時間が経過して消えたときに呼ぶ。 */
  onExpire?: (() => void) | undefined;
  /** 履歴や継続する状態との対応に使う任意の ID。 */
  id?: string | undefined;
};

/** 閉じるまで残る Toast（失敗・注意・お知らせで「取り消す」無し）。 */
type PersistentToast = Readonly<{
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
type ActiveToastSlot =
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
type ToastFocusEffect =
  | "none"
  | "restore-if-in-toast"
  | "restore-if-button-in-toast"
  | "restore-if-action-in-toast"
  | "restore-always";

/** 1 回の状態遷移の結果と、状態・タイマー・フォーカスの更新後に実行する作用。 */
export type ToastQueueTransition = Readonly<{
  state: ToastQueueState;
  currentChanged: boolean;
  timer: ToastTimerEffect;
  focus: ToastFocusEffect;
  recordHistory: readonly ShownToast[];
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

const persistentOf = (active: ActiveToastSlot): PersistentToast | undefined => {
  switch (active.kind) {
    case "idle":
      return undefined;
    case "persistent":
      return active.current;
    case "timed":
      return active.returnTo;
  }
};

type SlotApplyResult = Readonly<{
  active: ActiveToastSlot;
  replacedPersistent: PersistentToast | undefined;
}>;

/**
 * 「取り消す」付きが出ていない状態へ通知を 1 件適用する。
 * 失敗・注意・お知らせが別の残す通知で置き換わるときは、前の残す通知を「これまでの通知」へ回す。
 */
const applyShowToSlot = (active: ActiveToastSlot, entry: ShownToast): SlotApplyResult => {
  if (entry.durationMs === undefined) {
    return {
      active: { kind: "persistent", current: entry },
      replacedPersistent: persistentOf(active),
    };
  }
  switch (active.kind) {
    case "idle":
      return {
        active: { kind: "timed", current: entry, returnTo: undefined },
        replacedPersistent: undefined,
      };
    case "persistent":
      return {
        active: { kind: "timed", current: entry, returnTo: active.current },
        replacedPersistent: undefined,
      };
    case "timed":
      // constraint: 表示中の完了は別の時間付き Toast が来たら捨て、残す通知の戻り先だけを引き継ぐ
      return {
        active: { kind: "timed", current: entry, returnTo: active.returnTo },
        replacedPersistent: undefined,
      };
  }
};

type ResolvedAfterRemoval = Readonly<{
  state: ToastQueueState;
  recordHistory: readonly ShownToast[];
}>;

/**
 * 現在の Toast が終わった後に、戻る先の残す通知と待機列から次の状態を決める。
 * 待機列は `show` と同じ規則で先頭から 1 件ずつ適用し、「取り消す」付きが現在になった時点で止める。
 */
const resolveAfterCurrentRemoved = (
  active: Exclude<ActiveToastSlot, { kind: "idle" }>,
  queue: readonly ShownToast[],
): ResolvedAfterRemoval => {
  let nextActive: ActiveToastSlot =
    active.kind === "timed" && active.returnTo !== undefined
      ? { kind: "persistent", current: active.returnTo }
      : { kind: "idle" };
  const replacedHistory: ShownToast[] = [];

  for (let index = 0; index < queue.length; index += 1) {
    const queued = queue[index];
    if (queued === undefined) continue;
    const applied = applyShowToSlot(nextActive, queued);
    nextActive = applied.active;
    if (applied.replacedPersistent !== undefined) {
      replacedHistory.push(applied.replacedPersistent);
    }
    if (nextActive.kind === "timed" && isUndoToast(nextActive.current)) {
      return {
        state: { active: nextActive, queue: queue.slice(index + 1) },
        recordHistory: replacedHistory,
      };
    }
  }
  return {
    state: { active: nextActive, queue: [] },
    recordHistory: replacedHistory,
  };
};

const noOpTransition = (state: ToastQueueState): ToastQueueTransition => ({
  state,
  currentChanged: false,
  timer: { kind: "keep" },
  focus: "none",
  recordHistory: [],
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
          recordHistory: [],
          callback: undefined,
        };
      }
      const applied = applyShowToSlot(state.active, event.entry);
      const removesCloseButton =
        state.active.kind === "persistent" && applied.active.kind === "timed";
      return {
        state: { active: applied.active, queue: state.queue },
        currentChanged: true,
        timer: timerEffectForActive(applied.active),
        focus: removesCloseButton
          ? "restore-if-button-in-toast"
          : event.entry.options.action === undefined
            ? "restore-if-action-in-toast"
            : "none",
        recordHistory: applied.replacedPersistent !== undefined ? [applied.replacedPersistent] : [],
        callback: undefined,
      };
    }

    case "finish-current": {
      if (state.active.kind === "idle") return noOpTransition(state);
      const finished = state.active.current;
      const resolved = resolveAfterCurrentRemoved(state.active, state.queue);
      const callback =
        event.reason === "expire"
          ? finished.options.onExpire
          : event.reason === "undo"
            ? finished.options.undo?.onAction
            : undefined;
      return {
        state: resolved.state,
        currentChanged: true,
        timer: timerEffectForActive(resolved.state.active),
        focus: event.reason === "close" ? "restore-always" : "restore-if-in-toast",
        recordHistory:
          event.reason === "close" ? [finished, ...resolved.recordHistory] : resolved.recordHistory,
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
          recordHistory: [],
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
          recordHistory: [],
          callback: undefined,
        };
      }
      if (state.active.kind === "idle" || state.active.current.id !== event.id) {
        return noOpTransition(state);
      }
      const resolved = resolveAfterCurrentRemoved(state.active, state.queue);
      return {
        state: resolved.state,
        currentChanged: true,
        timer: timerEffectForActive(resolved.state.active),
        focus: "restore-if-in-toast",
        recordHistory: resolved.recordHistory,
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
              recordHistory: [],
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
        const resolved = resolveAfterCurrentRemoved(cleanedActive, nextQueue);
        return {
          state: resolved.state,
          currentChanged: true,
          timer: timerEffectForActive(resolved.state.active),
          focus: "restore-if-in-toast",
          recordHistory: resolved.recordHistory,
          callback: undefined,
        };
      }
      if (queueChanged || returnToChanged) {
        return {
          state: { active: cleanedActive, queue: nextQueue },
          currentChanged: false,
          timer: { kind: "keep" },
          focus: "none",
          recordHistory: [],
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
        recordHistory: [],
        callback: undefined,
      };
    }
  }
}
