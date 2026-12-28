import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { LiveRegion, type LiveUrgency } from "../../base/LiveRegion/LiveRegion";
import { LiveRegionHostProvider, useLiveRegionHost } from "../../base/LiveRegion/LiveRegionScope";
import { NOTICE_TONE_LABEL, type NoticeKind } from "../../base/Toast/NoticeIcon";
import { Toast, type ToastTestIds, type ToastTone } from "../../base/Toast/Toast";
import {
  type NoticeHistoryItem,
  type NoticeItem,
  prependNoticeHistory,
  sortNoticesByKind,
} from "./notice-types";
import {
  type ComputedToastPlacement,
  type ToastAvoidTarget,
  collectObstacleRects,
  computeToastPlacement,
  observeToastPlacement,
} from "./toast-placement";
import {
  EMPTY_TOAST_QUEUE_STATE,
  type ShownToast,
  type TimedToast,
  type ToastOptions,
  type ToastQueueEvent,
  type ToastQueueState,
  type ToastTimerEffect,
  activeToastOf,
  transitionToastQueue,
} from "./toast-queue";
import {
  NOTICE_HISTORY_LIMIT,
  remainingToastMsAfterPause,
  toastAutoDismissMs,
} from "./toast-timing";
import styles from "./ToastProvider.module.css";

export type { ToastOptions } from "./toast-queue";

/** `setNotice` の追加指定。 */
export type SetNoticeOptions = {
  /** `true` のときは Toast も一緒に出す。省くと件数の更新と読み上げだけを行う。 */
  toast?: boolean | undefined;
  /** `true` のときは、失敗の Toast にも `item.action` のボタンを置く。`toast` が `true` の失敗の通知だけで働く。 */
  toastAction?: boolean | undefined;
};

/** `useToast` が返す操作。 */
export type ToastApi = {
  /**
   * 知らせを出して読み上げる。フォーカスは移さない。
   * 「取り消す」の付いた Toast が出ている間は置き換えず、読み上げだけ先に行い、消えた後に帯へ出す。
   * 失敗・注意・お知らせが出ている間に完了が出たときは、完了が消えた後に前の Toast へ戻す。
   * 返す関数は、出した知らせがまだ残っているときだけ消す。
   */
  show: (options: ToastOptions) => () => void;
  /**
   * 出ている知らせを消す。次の操作が確定して知らせが要らなくなったときに呼ぶ。
   * フォーカスが Toast の中にあったときだけ、件数のボタン、既定の戻し先、または元の要素へ戻す。
   * 読み上げの文言は消さない。
   */
  dismiss: () => void;
  /** 知らせを出さずに読み上げだけを行う。 */
  announce: (text: string, urgency: LiveUrgency) => void;
  /**
   * 続いている状態（「今の状態」）を登録・更新する。
   * 返す関数で状態を解除でき、解除した通知は「これまでの通知」に残る。
   */
  setNotice: (item: NoticeItem, options?: SetNoticeOptions) => () => void;
  /** 続いている状態を ID で解除し、「これまでの通知」へ移す。 */
  removeNotice: (id: string) => void;
  /** 「お知らせ」の面を開く。閉じたときにフォーカスを戻す元の要素を渡せる。 */
  openNoticePanel: (trigger?: HTMLElement | null) => void;
  /** 「お知らせ」の面を閉じる。`restoreFocus` が `true` なら元の要素へフォーカスを戻す。 */
  closeNoticePanel: (restoreFocus?: boolean) => void;
  /** 「お知らせ」の面の開閉を切り替える。 */
  toggleNoticePanel: (trigger?: HTMLElement | null) => void;
};

/** `useNoticeCenter` が返す、件数のボタンと「お知らせ」の面の状態と操作。 */
export type NoticeCenterState = {
  /** 失敗・注意・お知らせの順に並んだ「今の状態」。 */
  items: readonly NoticeItem[];
  /** 閉じた失敗・注意・お知らせの履歴（新しい順に最大 20 件）。 */
  history: readonly NoticeHistoryItem[];
  /** 「お知らせ」の面が開いているか。 */
  isPanelOpen: boolean;
  /** 「お知らせ」の面の DOM ID（`aria-controls` に使う）。 */
  panelId: string;
  /** 「お知らせ」の面を開いた元の要素。位置決めとフォーカス復帰に使う。 */
  panelTrigger: HTMLElement | null;
  /** 「お知らせ」の面を開く。 */
  openPanel: (trigger?: HTMLElement | null) => void;
  /** 「お知らせ」の面を閉じる。 */
  closePanel: (restoreFocus?: boolean) => void;
  /** 「お知らせ」の面を切り替える。 */
  togglePanel: (trigger?: HTMLElement | null) => void;
  /**
   * 件数のボタンをフォーカス復帰先として登録する。
   * ボタンが `ToastProvider` と別の一覧を表示するときは、その件数を `itemCount` に渡す。
   */
  registerCountButton: (element: HTMLElement | null, itemCount?: number) => void;
};

type ToastControl = ToastApi & {
  /** 知らせを隠す数を 1 つ増やし、戻す関数を返す。「お知らせ」の面を開いている間、知らせを重ねず時間も止める。 */
  retreat: () => () => void;
};

type ToastState = {
  toast: ShownToast | undefined;
  isRetreated: boolean;
  closeByUser: () => void;
  undoByUser: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: (event: FocusEvent) => void;
};

const ControlContext = createContext<ToastControl | undefined>(undefined);
const StateContext = createContext<ToastState | undefined>(undefined);
const NoticeCenterContext = createContext<NoticeCenterState | undefined>(undefined);

const isFocusableElement = (target: HTMLElement | null | undefined): target is HTMLElement =>
  target !== null &&
  target !== undefined &&
  target.isConnected &&
  target !== document.body &&
  !target.matches(":disabled, [aria-disabled='true']");

const focusIfAvailable = (target: HTMLElement | null | undefined): boolean => {
  if (!isFocusableElement(target)) return false;
  target.focus();
  return true;
};

const CLOCK_DIGITS = 2;

const formatClockTime = (): string => {
  const now = new Date();
  const hours = String(now.getHours()).padStart(CLOCK_DIGITS, "0");
  const minutes = String(now.getMinutes()).padStart(CLOCK_DIGITS, "0");
  return `${hours}:${minutes}`;
};

const formatAnnouncement = (tone: ToastTone, title: string, message?: string): string => {
  const body = message === undefined ? title : `${title} ${message}`;
  return `${NOTICE_TONE_LABEL[tone]}: ${body}`;
};

const toNoticeKind = (tone: ToastTone | undefined): NoticeKind | undefined => {
  const resolved = tone ?? "info";
  return resolved === "success" ? undefined : resolved;
};

/** ToastProvider の props。formatTimestamp を省くと、履歴の時刻は現地時刻の HH:MM になる。 */
export type ToastProviderProps = {
  children: ReactNode;
  /**
   * Toast が消えるときに Toast 内にフォーカスがあり、件数のボタンが無い場合の既定のフォーカス移動先
   * （例: 「…」メニューのボタン）。
   */
  fallbackFocusRef?: RefObject<HTMLElement | null> | undefined;
  /** 履歴の時刻文字列を返す関数。テストで時刻を固定したいときに渡す。 */
  formatTimestamp?: (() => string) | undefined;
};

/**
 * 通知（`Toast`）、件数の状態、「お知らせ」の面、および読み上げの `LiveRegion` をまとめて管理する。
 *
 * - 完了は 4 秒、「取り消す」付きは 5 秒で自動消去する。ポインタ・フォーカス・「お知らせ」の面が開いている間は計測を止め、再開時は残り時間を 1.5 秒以上にする。
 * - 失敗・注意・お知らせは閉じるまで残す。その間に完了が出たときは、完了が消えた後に前の Toast へ戻す。
 * - 「取り消す」付きの Toast が出ている間に別の通知が出ても置き換えず、読み上げと件数更新だけを先に行い、「取り消す」付きが消えてから帯へ出す。
 * - 閉じた失敗・注意・お知らせは「これまでの通知」に新しい順で最大 20 件まで残す。完了と「取り消す」付きは残さない。
 * - F6 キーで表示中の Toast へフォーカスを移せる。
 *
 * @param props - 子要素、既定のフォーカス復帰先、時刻整形関数
 * @returns Context と常設の `LiveRegion` を含む要素
 *
 * @example
 * ```tsx
 * <ToastProvider>
 *   <App />
 *   <ToastViewport />
 * </ToastProvider>
 * ```
 */
export function ToastProvider({
  children,
  fallbackFocusRef,
  formatTimestamp = formatClockTime,
}: ToastProviderProps): ReactElement {
  const panelId = useId();
  const [toast, setToast] = useState<ShownToast | undefined>(undefined);
  const [notices, setNotices] = useState<readonly NoticeItem[]>([]);
  const [rawHistory, setRawHistory] = useState<readonly NoticeHistoryItem[]>([]);
  const [isPanelOpen, setPanelOpen] = useState(false);
  const [panelTrigger, setPanelTrigger] = useState<HTMLElement | null>(null);
  const [retreatCount, setRetreatCount] = useState(0);

  const { announce, host, outerAnnouncement } = useLiveRegionHost();

  const nextToastId = useRef(0);
  const originRef = useRef<HTMLElement | null>(null);
  const noticeOriginRef = useRef<HTMLElement | null>(null);
  const countButtonRef = useRef<HTMLElement | null>(null);
  const countButtonItemCountRef = useRef<number | undefined>(undefined);
  const panelTriggerRef = useRef<HTMLElement | null>(null);
  const fallbackFocusRefLatest = useRef(fallbackFocusRef);
  const formatTimestampRef = useRef(formatTimestamp);

  useLayoutEffect(() => {
    fallbackFocusRefLatest.current = fallbackFocusRef;
    formatTimestampRef.current = formatTimestamp;
  }, [fallbackFocusRef, formatTimestamp]);

  const queueStateRef = useRef<ToastQueueState>(EMPTY_TOAST_QUEUE_STATE);
  const noticesRef = useRef<readonly NoticeItem[]>([]);
  const retreatCountRef = useRef(0);
  const isPanelOpenRef = useRef(false);

  const timerIdRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const remainingMsRef = useRef(0);
  const startedAtMsRef = useRef<number | undefined>(undefined);
  const pointerInsideRef = useRef(false);
  const focusInsideRef = useRef(false);

  const isPaused = useCallback(
    () => retreatCountRef.current > 0 || pointerInsideRef.current || focusInsideRef.current,
    [],
  );

  const clearTimer = useCallback(() => {
    if (timerIdRef.current !== undefined) {
      clearTimeout(timerIdRef.current);
      timerIdRef.current = undefined;
    }
    startedAtMsRef.current = undefined;
  }, []);

  const pauseTimer = useCallback(() => {
    if (timerIdRef.current === undefined || startedAtMsRef.current === undefined) return;
    clearTimeout(timerIdRef.current);
    timerIdRef.current = undefined;
    const elapsed = Date.now() - startedAtMsRef.current;
    startedAtMsRef.current = undefined;
    remainingMsRef.current = remainingToastMsAfterPause(remainingMsRef.current, elapsed);
  }, []);

  const rememberExternalOrigin = useCallback((candidate: EventTarget | null) => {
    if (
      candidate instanceof HTMLElement &&
      candidate !== countButtonRef.current &&
      candidate.closest("[data-toast-viewport]") === null &&
      candidate.closest("[data-notice-panel]") === null
    ) {
      noticeOriginRef.current = candidate;
    }
  }, []);

  const isCountButtonDisappearing = useCallback(
    () => (countButtonItemCountRef.current ?? noticesRef.current.length) === 0,
    [],
  );

  const restoreFocusAfterToast = useCallback((): boolean => {
    const countDisappearing = isCountButtonDisappearing();
    const countButton = countButtonRef.current;
    if (!countDisappearing && focusIfAvailable(countButton)) return true;
    if (focusIfAvailable(fallbackFocusRefLatest.current?.current)) return true;
    if (
      (!countDisappearing || originRef.current !== countButton) &&
      focusIfAvailable(originRef.current)
    ) {
      return true;
    }
    if (
      (!countDisappearing || noticeOriginRef.current !== countButton) &&
      focusIfAvailable(noticeOriginRef.current)
    ) {
      return true;
    }
    return false;
  }, [isCountButtonDisappearing]);

  const recordToastHistory = useCallback((entry: ShownToast) => {
    if (entry.options.undo !== undefined) return;
    const kind = toNoticeKind(entry.options.tone);
    if (kind === undefined) return;
    const item: NoticeHistoryItem = {
      id: entry.options.id ?? `toast-${entry.id}`,
      kind,
      title: entry.options.title,
      message: entry.options.message,
      timestamp: formatTimestampRef.current(),
    };
    setRawHistory((prev) =>
      prependNoticeHistory(prev, item, NOTICE_HISTORY_LIMIT + noticesRef.current.length),
    );
  }, []);

  const applyEventRef = useRef<(event: ToastQueueEvent) => void>(() => undefined);

  const startTimerFor = useCallback(
    (entry: TimedToast) => {
      clearTimer();
      remainingMsRef.current = entry.durationMs;
      if (!isPaused()) {
        startedAtMsRef.current = Date.now();
        timerIdRef.current = setTimeout(() => {
          applyEventRef.current({ kind: "finish-current", reason: "expire" });
        }, remainingMsRef.current);
      }
    },
    [clearTimer, isPaused],
  );

  const applyTimerEffect = useCallback(
    (effect: ToastTimerEffect) => {
      switch (effect.kind) {
        case "keep":
          return;
        case "clear":
          clearTimer();
          return;
        case "start":
          startTimerFor(effect.entry);
          return;
      }
    },
    [clearTimer, startTimerFor],
  );

  const applyEvent = useCallback(
    (event: ToastQueueEvent) => {
      const activeElement = document.activeElement;
      const hasFocusInToast =
        activeElement instanceof HTMLElement &&
        activeElement.closest("[data-toast-viewport]") !== null;
      const hasFocusOnButtonInToast = hasFocusInToast && activeElement.closest("button") !== null;

      const hasFocusOnAction =
        hasFocusInToast && activeElement.closest("[data-toast-action]") !== null;

      const transition = transitionToastQueue(queueStateRef.current, event);
      queueStateRef.current = transition.state;
      const nextToast = activeToastOf(transition.state);

      if (transition.currentChanged) {
        setToast(nextToast);
        if (nextToast === undefined) {
          pointerInsideRef.current = false;
          focusInsideRef.current = false;
        }
      }

      for (const historyEntry of transition.recordHistory) {
        recordToastHistory(historyEntry);
      }

      const shouldRestoreFocus =
        transition.focus === "restore-always" ||
        (transition.focus === "restore-if-in-toast" && hasFocusInToast) ||
        (transition.focus === "restore-if-button-in-toast" && hasFocusOnButtonInToast) ||
        (transition.focus === "restore-if-action-in-toast" && hasFocusOnAction);
      if (shouldRestoreFocus) {
        focusInsideRef.current = false;
        const restored = restoreFocusAfterToast();
        if (
          !restored &&
          hasFocusInToast &&
          nextToast !== undefined &&
          activeElement instanceof HTMLElement
        ) {
          activeElement.blur();
        }
      }

      if (transition.currentChanged && nextToast === undefined) {
        originRef.current = null;
      }

      applyTimerEffect(transition.timer);
      transition.callback?.();
    },
    [applyTimerEffect, recordToastHistory, restoreFocusAfterToast],
  );

  useLayoutEffect(() => {
    applyEventRef.current = applyEvent;
  }, [applyEvent]);

  const resumeTimer = useCallback(() => {
    const activeToast = activeToastOf(queueStateRef.current);
    if (
      isPaused() ||
      activeToast === undefined ||
      activeToast.durationMs === undefined ||
      timerIdRef.current !== undefined
    ) {
      return;
    }
    startedAtMsRef.current = Date.now();
    timerIdRef.current = setTimeout(() => {
      applyEventRef.current({ kind: "finish-current", reason: "expire" });
    }, remainingMsRef.current);
  }, [isPaused]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const removeToastById = useCallback(
    (id: number) => {
      applyEvent({ kind: "remove-by-id", id });
    },
    [applyEvent],
  );

  const dismiss = useCallback(() => {
    applyEvent({ kind: "dismiss-all" });
  }, [applyEvent]);

  const show = useCallback(
    (options: ToastOptions) => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        !active.closest("[data-toast-viewport], [data-notice-panel]")
      ) {
        originRef.current = active;
        rememberExternalOrigin(active);
      }
      const tone = options.tone ?? "info";
      announce(formatAnnouncement(tone, options.title, options.message), options.urgency);

      nextToastId.current += 1;
      const durationMs = toastAutoDismissMs(options);
      const entry: ShownToast =
        durationMs === undefined
          ? { id: nextToastId.current, options, durationMs: undefined }
          : { id: nextToastId.current, options, durationMs };

      applyEvent({ kind: "show", entry });
      return () => removeToastById(entry.id);
    },
    [announce, applyEvent, rememberExternalOrigin, removeToastById],
  );

  const closeByUser = useCallback(() => {
    applyEvent({ kind: "finish-current", reason: "close" });
  }, [applyEvent]);

  const undoByUser = useCallback(() => {
    applyEvent({ kind: "finish-current", reason: "undo" });
  }, [applyEvent]);

  const onPointerEnter = useCallback(() => {
    pointerInsideRef.current = true;
    pauseTimer();
  }, [pauseTimer]);

  const onPointerLeave = useCallback(() => {
    pointerInsideRef.current = false;
    resumeTimer();
  }, [resumeTimer]);

  const onFocus = useCallback(() => {
    focusInsideRef.current = true;
    pauseTimer();
  }, [pauseTimer]);

  const onBlur = useCallback(
    (event: FocusEvent) => {
      const container = event.currentTarget;
      if (
        container instanceof Node &&
        event.relatedTarget instanceof Node &&
        container.contains(event.relatedTarget)
      ) {
        return;
      }
      focusInsideRef.current = false;
      resumeTimer();
    },
    [resumeTimer],
  );

  const retreat = useCallback(() => {
    retreatCountRef.current += 1;
    pauseTimer();
    setRetreatCount(retreatCountRef.current);
    let isReleased = false;
    return () => {
      if (isReleased) return;
      isReleased = true;
      retreatCountRef.current = Math.max(0, retreatCountRef.current - 1);
      setRetreatCount(retreatCountRef.current);
      if (retreatCountRef.current === 0) {
        pointerInsideRef.current = false;
        focusInsideRef.current = false;
        resumeTimer();
      }
    };
  }, [pauseTimer, resumeTimer]);

  const panelRetreatReleaseRef = useRef<(() => void) | undefined>(undefined);

  const openNoticePanel = useCallback(
    (trigger?: HTMLElement | null) => {
      rememberExternalOrigin(document.activeElement);
      const opener =
        trigger ??
        (document.activeElement instanceof HTMLElement ? document.activeElement : null) ??
        countButtonRef.current;
      panelTriggerRef.current = opener;
      setPanelTrigger(opener);
      if (!isPanelOpenRef.current) {
        isPanelOpenRef.current = true;
        setPanelOpen(true);
        panelRetreatReleaseRef.current = retreat();
      }
    },
    [rememberExternalOrigin, retreat],
  );

  const closeNoticePanel = useCallback(
    (restoreFocus = true) => {
      if (!isPanelOpenRef.current) return;
      isPanelOpenRef.current = false;
      setPanelOpen(false);
      panelRetreatReleaseRef.current?.();
      panelRetreatReleaseRef.current = undefined;
      if (restoreFocus) {
        const countDisappearing = isCountButtonDisappearing();
        const countButton = countButtonRef.current;
        const trigger = panelTriggerRef.current;
        const triggerAvailable = !(countDisappearing && trigger === countButton);
        if (!(triggerAvailable && focusIfAvailable(trigger))) {
          restoreFocusAfterToast();
        }
      }
    },
    [isCountButtonDisappearing, restoreFocusAfterToast],
  );

  const toggleNoticePanel = useCallback(
    (trigger?: HTMLElement | null) => {
      if (isPanelOpenRef.current) closeNoticePanel(true);
      else openNoticePanel(trigger);
    },
    [closeNoticePanel, openNoticePanel],
  );

  const removeNotice = useCallback(
    (id: string) => {
      const existing = noticesRef.current.find((item) => item.id === id);
      if (existing === undefined) return;
      const nextNotices = noticesRef.current.filter((item) => item.id !== id);
      noticesRef.current = nextNotices;
      setNotices(nextNotices);

      setRawHistory((prev) =>
        prependNoticeHistory(
          prev,
          {
            id: existing.id,
            kind: existing.kind,
            title: existing.title,
            message: existing.message,
            timestamp: formatTimestampRef.current(),
          },
          NOTICE_HISTORY_LIMIT + nextNotices.length,
        ),
      );

      const countBecomesZero = nextNotices.length === 0;
      const countButton = countButtonRef.current;
      const active = document.activeElement;
      const focusOnCountButton =
        countButton !== null && active instanceof Node && countButton.contains(active);

      applyEvent({ kind: "remove-by-notice-id", noticeId: id });

      if (countBecomesZero && focusOnCountButton) {
        restoreFocusAfterToast();
      }
    },
    [applyEvent, restoreFocusAfterToast],
  );

  const setNotice = useCallback(
    (item: NoticeItem, options?: SetNoticeOptions) => {
      rememberExternalOrigin(document.activeElement);
      const existing = noticesRef.current.find((entry) => entry.id === item.id);
      const nextNotices = existing
        ? noticesRef.current.map((entry) => (entry.id === item.id ? item : entry))
        : [...noticesRef.current, item];
      noticesRef.current = nextNotices;
      setNotices(nextNotices);

      const urgency: LiveUrgency = item.kind === "danger" ? "alert" : "status";
      if (options?.toast) {
        const content = { id: item.id, title: item.title, message: item.message, urgency };
        show(
          item.kind === "danger" && options.toastAction
            ? { ...content, tone: item.kind, action: item.action }
            : { ...content, tone: item.kind },
        );
      } else if (
        existing === undefined ||
        existing.title !== item.title ||
        existing.message !== item.message ||
        existing.kind !== item.kind
      ) {
        announce(formatAnnouncement(item.kind, item.title, item.message), urgency);
      }

      return () => removeNotice(item.id);
    },
    [announce, rememberExternalOrigin, removeNotice, show],
  );

  const registerCountButton = useCallback((element: HTMLElement | null, itemCount?: number) => {
    countButtonRef.current = element;
    countButtonItemCountRef.current = itemCount;
  }, []);

  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      if (event.target === countButtonRef.current) {
        rememberExternalOrigin(event.relatedTarget);
      }
    };
    window.addEventListener("focusin", handleFocusIn);
    return () => window.removeEventListener("focusin", handleFocusIn);
  }, [rememberExternalOrigin]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "F6" ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing
      ) {
        return;
      }
      if (activeToastOf(queueStateRef.current) === undefined || retreatCountRef.current > 0) return;
      const viewport = document.querySelector<HTMLElement>("[data-toast-viewport]");
      if (viewport === null) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && viewport.contains(active)) {
        event.preventDefault();
        event.stopPropagation();
        restoreFocusAfterToast();
        return;
      }
      const target =
        viewport.querySelector<HTMLElement>("button:not(:disabled)") ??
        viewport.querySelector<HTMLElement>("[tabindex='-1']");
      if (target === null) return;
      target.focus();
      if (document.activeElement !== target) return;
      if (active instanceof HTMLElement) {
        originRef.current = active;
        rememberExternalOrigin(active);
      }
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [rememberExternalOrigin, restoreFocusAfterToast]);

  const sortedNotices = useMemo(() => sortNoticesByKind(notices), [notices]);
  const visibleHistory = useMemo(() => {
    const activeIds = new Set(notices.map((item) => item.id));
    return rawHistory.filter((entry) => !activeIds.has(entry.id)).slice(0, NOTICE_HISTORY_LIMIT);
  }, [notices, rawHistory]);

  const control = useMemo<ToastControl>(
    () => ({
      show,
      dismiss,
      announce,
      setNotice,
      removeNotice,
      openNoticePanel,
      closeNoticePanel,
      toggleNoticePanel,
      retreat,
    }),
    [
      show,
      dismiss,
      announce,
      setNotice,
      removeNotice,
      openNoticePanel,
      closeNoticePanel,
      toggleNoticePanel,
      retreat,
    ],
  );

  const state = useMemo<ToastState>(
    () => ({
      toast,
      isRetreated: retreatCount > 0,
      closeByUser,
      undoByUser,
      onPointerEnter,
      onPointerLeave,
      onFocus,
      onBlur,
    }),
    [toast, retreatCount, closeByUser, undoByUser, onPointerEnter, onPointerLeave, onFocus, onBlur],
  );

  const noticeCenter = useMemo<NoticeCenterState>(
    () => ({
      items: sortedNotices,
      history: visibleHistory,
      isPanelOpen,
      panelId,
      panelTrigger,
      openPanel: openNoticePanel,
      closePanel: closeNoticePanel,
      togglePanel: toggleNoticePanel,
      registerCountButton,
    }),
    [
      sortedNotices,
      visibleHistory,
      isPanelOpen,
      panelId,
      panelTrigger,
      openNoticePanel,
      closeNoticePanel,
      toggleNoticePanel,
      registerCountButton,
    ],
  );

  return (
    <ControlContext value={control}>
      <StateContext value={state}>
        <NoticeCenterContext value={noticeCenter}>
          <LiveRegionHostProvider host={host}>
            {children}
            <LiveRegion announcement={outerAnnouncement} />
          </LiveRegionHostProvider>
        </NoticeCenterContext>
      </StateContext>
    </ControlContext>
  );
}

/**
 * 通知を出す操作を返す。`ToastProvider` の外で呼ぶと例外を投げる。
 *
 * @returns Toast と継続する通知・面の操作 API
 *
 * @example
 * ```tsx
 * const { show } = useToast();
 * const onSaved = () => show({ title: "保存しました", tone: "success", urgency: "status" });
 * ```
 */
export function useToast(): ToastApi {
  const control = use(ControlContext);
  if (control === undefined) throw new Error("useToast は ToastProvider の中で呼ぶ");
  return control;
}

/**
 * 「お知らせ」の件数・履歴・面の開閉状態を返す。`ToastProvider` の外では `undefined` を返す。
 *
 * @returns お知らせの状態と操作、またはプロバイダ外なら `undefined`
 *
 * @example
 * ```tsx
 * const center = useNoticeCenter();
 * const count = center?.items.length ?? 0;
 * ```
 */
export function useNoticeCenter(): NoticeCenterState | undefined {
  return use(NoticeCenterContext);
}

/**
 * 「お知らせ」の面を開いている間に知らせを隠し時間計測を止める関数を返す。
 * `ToastProvider` の外では `undefined` を返す。
 *
 * @returns 隠す開始関数、またはプロバイダ外なら `undefined`
 */
export function useToastRetreat(): (() => () => void) | undefined {
  return use(ControlContext)?.retreat;
}

/** ToastViewport の props。avoidBottom などを省いても、data-toast-avoid に bottom、top、interactive を指定した要素を、避ける対象として集める。 */
export type ToastViewportProps = {
  /** 知らせの枠、閉じるボタン、取り消すボタンの `data-testid`。 */
  testIds?: ToastTestIds | undefined;
  /** Toast を収める作業領域の Ref。省くと画面全体を使う。 */
  boundsRef?: RefObject<HTMLElement | null> | undefined;
  /** 下端のバー、状態の行、補助キーの帯、端末の入力の行、ページ送り。Toast はこれらの 10px 上に置く。 */
  avoidBottom?: readonly ToastAvoidTarget[] | undefined;
  /** 上端の帯。操作の要素と重なって上へ移すとき、これらの 8px 下に置く。 */
  avoidTop?: readonly ToastAvoidTarget[] | undefined;
  /** 下端で重なりを避ける操作の要素。 */
  avoidInteractive?: readonly ToastAvoidTarget[] | undefined;
};

/**
 * Toast を表示する場所。下端の要素の 10px 上に置き、操作の要素と重なるときは上の帯の下へ移す。
 * PC では幅を 520px までにして中央に置き、スマホでは左右に 10px を空ける。
 * 避ける要素は `avoidBottom`・`avoidTop`・`avoidInteractive` props か `data-toast-avoid` 属性で伝える。
 *
 * @param props - テスト ID、基準領域、避ける要素の指定
 * @returns 表示中の Toast 要素、または非表示時は `null`
 *
 * @example
 * ```tsx
 * <ToastViewport avoidBottom={['[data-testid="status-bar"]']} />
 * ```
 */
export function ToastViewport({
  testIds,
  boundsRef,
  avoidBottom,
  avoidTop,
  avoidInteractive,
}: ToastViewportProps): ReactElement | null {
  const state = use(StateContext);
  if (state === undefined) throw new Error("ToastViewport は ToastProvider の中に置く");

  const viewportRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<ComputedToastPlacement | undefined>(undefined);

  const {
    toast,
    isRetreated,
    closeByUser,
    undoByUser,
    onPointerEnter,
    onPointerLeave,
    onFocus,
    onBlur,
  } = state;

  const isShort = toast !== undefined && toast.durationMs !== undefined;

  const measure = useCallback(() => {
    const node = viewportRef.current;
    if (node === null || toast === undefined || isRetreated) return;
    const visualViewport = window.visualViewport;
    const viewportWidth =
      visualViewport !== null && visualViewport !== undefined
        ? Math.min(window.innerWidth, visualViewport.width)
        : window.innerWidth;
    const viewportHeight =
      visualViewport !== null && visualViewport !== undefined
        ? Math.min(window.innerHeight, visualViewport.offsetTop + visualViewport.height)
        : window.innerHeight;
    const boundsElement = boundsRef?.current;
    const boundsRect =
      boundsElement !== null && boundsElement !== undefined
        ? boundsElement.getBoundingClientRect()
        : undefined;
    const validBounds =
      boundsRect !== undefined && boundsRect.width > 0 && boundsRect.height > 0
        ? {
            left: boundsRect.left,
            right: boundsRect.right,
            top: boundsRect.top,
            bottom: boundsRect.bottom,
          }
        : undefined;
    const preliminary = computeToastPlacement({
      viewportWidth,
      viewportHeight,
      bounds: validBounds,
      toastWidth: 0,
      toastHeight: 0,
      isShort,
      bottomObstacles: [],
      topObstacles: [],
      interactiveObstacles: [],
    });
    // constraint: 前の Toast の left が残ったままだと右端で折り返され幅を誤測するため、測る前に left を 0 に戻す
    node.style.left = "0px";
    node.style.maxWidth = `${preliminary.maxWidth}px`;
    node.style.width = preliminary.fullWidth ? `${preliminary.maxWidth}px` : "";
    const rect = node.getBoundingClientRect();
    const next = computeToastPlacement({
      viewportWidth,
      viewportHeight,
      bounds: validBounds,
      toastWidth: rect.width,
      toastHeight: rect.height,
      isShort,
      bottomObstacles: collectObstacleRects("bottom", avoidBottom),
      topObstacles: collectObstacleRects("top", avoidTop),
      interactiveObstacles: collectObstacleRects("interactive", avoidInteractive),
    });
    node.style.left = `${next.left}px`;
    node.style.top = `${next.top}px`;
    node.style.maxWidth = `${next.maxWidth}px`;
    node.style.width = next.fullWidth ? `${next.maxWidth}px` : "";
    setPlacement((prev) =>
      prev !== undefined &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.maxWidth === next.maxWidth &&
      prev.fullWidth === next.fullWidth &&
      prev.zone === next.zone
        ? prev
        : next,
    );
  }, [avoidBottom, avoidInteractive, avoidTop, boundsRef, isRetreated, isShort, toast]);

  useLayoutEffect(() => {
    if (toast === undefined || isRetreated) return;
    return observeToastPlacement({
      viewportRef,
      boundsRef,
      avoidBottom,
      avoidTop,
      avoidInteractive,
      measure,
    });
  }, [avoidBottom, avoidInteractive, avoidTop, boundsRef, isRetreated, measure, toast]);

  if (toast === undefined || isRetreated) return null;

  const undoAction =
    toast.options.undo === undefined
      ? undefined
      : { label: toast.options.undo.label, onAction: undoByUser };

  const content = (
    <div
      className={styles["viewport"]}
      data-toast-viewport=""
      data-toast-zone={placement?.zone ?? "bottom"}
      ref={viewportRef}
      style={
        placement === undefined
          ? undefined
          : {
              left: `${placement.left}px`,
              top: `${placement.top}px`,
              maxWidth: `${placement.maxWidth}px`,
              width: placement.fullWidth ? `${placement.maxWidth}px` : undefined,
            }
      }
    >
      <div className={styles["toast"]} data-testid={toast.options.testId} {...toast.options.mark}>
        <Toast
          {...(toast.options.action === undefined
            ? { undo: undoAction }
            : { action: toast.options.action })}
          message={toast.options.message}
          onBlur={onBlur}
          onClose={isShort ? undefined : closeByUser}
          onFocus={onFocus}
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
          testIds={testIds}
          title={toast.options.title}
          tone={toast.options.tone}
        />
      </div>
    </div>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
}
