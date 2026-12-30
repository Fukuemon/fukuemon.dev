import { clsx } from "clsx";
import {
  type ReactElement,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { NOTICE_TONE_LABEL, NoticeIcon, type NoticeKind } from "../../base/Toast/NoticeIcon";
import {
  type NoticeHistoryItem,
  type NoticeItem,
  sortNoticesByKind,
} from "../ToastProvider/notice-types";
import { useNoticeCenter, useToastRetreat } from "../ToastProvider/ToastProvider";
import styles from "./NoticePanel.module.css";

/** 「お知らせ」の面と閉じるボタンの `data-testid`。 */
export type NoticePanelTestIds = {
  panel?: string | undefined;
  close?: string | undefined;
};

/** 「お知らせ」の面の props。省いた値は `ToastProvider` から取る。 */
export type NoticePanelProps = {
  /** 開いているか。省くと `ToastProvider` の開閉状態を使う。 */
  isOpen?: boolean | undefined;
  /** 「今の状態」の一覧。省くと `ToastProvider` の一覧を使う。 */
  items?: readonly NoticeItem[] | undefined;
  /** 「これまでの通知」の一覧。省くと `ToastProvider` の履歴を使う。 */
  history?: readonly NoticeHistoryItem[] | undefined;
  /** 閉じるときに呼ぶ。省くと `ToastProvider` の閉じる処理を使う。 */
  onClose?: ((restoreFocus: boolean) => void) | undefined;
  /** 位置の基準とするボタンの Ref。省くと `ToastProvider` が記録した開くボタンを使う。 */
  anchorRef?: RefObject<HTMLElement | null> | undefined;
  /** 配置方法。`anchored` はボタンの上下に重ね、`inline` は通常の流れの中に描く。 */
  placement?: "anchored" | "inline" | undefined;
  /** DOM の ID（`aria-controls` の接続先）。 */
  id?: string | undefined;
  /** 閉じるボタンの読み上げる名前。 */
  closeLabel?: string | undefined;
  /** 面と閉じるボタンの `data-testid`。 */
  testIds?: NoticePanelTestIds | undefined;
};

type AnchoredPosition = Readonly<{
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}>;

const DESKTOP_BREAKPOINT_PX = 768;
const DESKTOP_PANEL_WIDTH_PX = 400;
const MOBILE_SIDE_MARGIN_PX = 10;
const DESKTOP_SIDE_MARGIN_PX = 12;
const PANEL_MAX_HEIGHT_PX = 520;
const ANCHOR_GAP_PX = 8;
const MIN_PANEL_ROOM_PX = 160;
const ICON_SIZE_PX = 20;
const CLOSE_ICON_SIZE_PX = 20;
const BOTH_SIDES = 2;
const HALF = 2;
const EMPTY_ITEMS: readonly NoticeItem[] = [];
const EMPTY_HISTORY: readonly NoticeHistoryItem[] = [];

const kindTextClass: Readonly<Record<NoticeKind, string | undefined>> = {
  danger: styles["kindDanger"],
  warning: styles["kindWarning"],
  info: styles["kindInfo"],
};

const iconToneClass: Readonly<Record<NoticeKind, string | undefined>> = {
  danger: styles["iconDanger"],
  warning: styles["iconWarning"],
  info: styles["iconInfo"],
};

function computeAnchoredPosition(
  anchor: HTMLElement | null,
  panelHeight: number,
): AnchoredPosition {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isWide = vw >= DESKTOP_BREAKPOINT_PX;
  const width = isWide
    ? Math.min(DESKTOP_PANEL_WIDTH_PX, vw - DESKTOP_SIDE_MARGIN_PX * BOTH_SIDES)
    : Math.max(0, vw - MOBILE_SIDE_MARGIN_PX * BOTH_SIDES);

  if (anchor === null || !anchor.isConnected) {
    const left = isWide
      ? Math.max(DESKTOP_SIDE_MARGIN_PX, vw - width - DESKTOP_SIDE_MARGIN_PX)
      : MOBILE_SIDE_MARGIN_PX;
    const maxHeight = Math.min(
      PANEL_MAX_HEIGHT_PX,
      Math.max(MIN_PANEL_ROOM_PX, vh - DESKTOP_SIDE_MARGIN_PX * BOTH_SIDES),
    );
    const top = Math.max(
      DESKTOP_SIDE_MARGIN_PX,
      vh - Math.min(panelHeight || maxHeight, maxHeight) - DESKTOP_SIDE_MARGIN_PX,
    );
    return { left, top, width, maxHeight };
  }

  const rect = anchor.getBoundingClientRect();
  const inLowerHalf = rect.top > vh / HALF;
  const room = inLowerHalf
    ? rect.top - ANCHOR_GAP_PX - DESKTOP_SIDE_MARGIN_PX
    : vh - rect.bottom - ANCHOR_GAP_PX - DESKTOP_SIDE_MARGIN_PX;
  const maxHeight = Math.min(PANEL_MAX_HEIGHT_PX, Math.max(MIN_PANEL_ROOM_PX, room));
  const usedHeight = Math.min(panelHeight || maxHeight, maxHeight);

  const left = isWide
    ? Math.min(
        Math.max(DESKTOP_SIDE_MARGIN_PX, rect.right - width),
        vw - width - DESKTOP_SIDE_MARGIN_PX,
      )
    : MOBILE_SIDE_MARGIN_PX;
  const rawTop = inLowerHalf ? rect.top - usedHeight - ANCHOR_GAP_PX : rect.bottom + ANCHOR_GAP_PX;
  const top = Math.min(
    Math.max(DESKTOP_SIDE_MARGIN_PX, rawTop),
    Math.max(DESKTOP_SIDE_MARGIN_PX, vh - usedHeight - DESKTOP_SIDE_MARGIN_PX),
  );
  return { left, top, width, maxHeight };
}

/**
 * 今の状態と閉じた通知を一覧で読む「お知らせ」の面（packages/ui/adr/floating-toast-and-anchored-notice.md）。
 * 「今の状態」は失敗・注意・お知らせの順に並べ、1 件につき復帰の操作を 1 つまで置ける。
 * 「これまでの通知」は閉じた失敗・注意・お知らせを新しい順に 20 件まで並べる。
 * 開いている間は Toast を隠して時間計測を止め、Escape キーか閉じるボタンで閉じると元のボタンへフォーカスを戻す。
 *
 * @param props - 開閉状態、今の状態、これまでの通知、配置方法、閉じる処理
 * @returns 開いているときの dialog 要素、または閉じているときは `null`
 *
 * @example
 * ```tsx
 * <NoticePanel />
 * ```
 */
export function NoticePanel({
  isOpen: isOpenProp,
  items: itemsProp,
  history: historyProp,
  onClose,
  anchorRef,
  placement = "anchored",
  id: idProp,
  closeLabel = "お知らせを閉じる",
  testIds,
}: NoticePanelProps): ReactElement | null {
  const center = useNoticeCenter();
  const retreat = useToastRetreat();
  const fallbackId = useId();
  const titleId = useId();

  const panelRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasFocusInsidePanelRef = useRef(false);
  const [position, setPosition] = useState<AnchoredPosition | undefined>(undefined);

  const isControlledOpen = isOpenProp !== undefined;
  const isOpen = isOpenProp ?? center?.isPanelOpen ?? false;
  const items = useMemo(
    () => (itemsProp !== undefined ? sortNoticesByKind(itemsProp) : (center?.items ?? EMPTY_ITEMS)),
    [center?.items, itemsProp],
  );
  const history = historyProp ?? center?.history ?? EMPTY_HISTORY;
  const panelId = idProp ?? center?.panelId ?? fallbackId;

  const resolveAnchor = useCallback(
    () => anchorRef?.current ?? center?.panelTrigger ?? null,
    [anchorRef, center?.panelTrigger],
  );

  const closePanel = useCallback(
    (restoreFocus: boolean) => {
      if (onClose !== undefined) {
        onClose(restoreFocus);
        if (restoreFocus) resolveAnchor()?.focus();
      } else {
        center?.closePanel(restoreFocus);
      }
    },
    [center, onClose, resolveAnchor],
  );

  useLayoutEffect(() => {
    if (!isControlledOpen || !isOpen || retreat === undefined) return;
    return retreat();
  }, [isControlledOpen, isOpen, retreat]);

  useLayoutEffect(() => {
    if (!isOpen) {
      wasFocusInsidePanelRef.current = false;
      return;
    }
    const panel = panelRef.current;
    if (panel === null) return;
    const handleFocusIn = () => {
      wasFocusInsidePanelRef.current = true;
    };
    const handleFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget instanceof Node && !panel.contains(event.relatedTarget)) {
        wasFocusInsidePanelRef.current = false;
      }
    };
    const handlePointerDownOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target)) {
        wasFocusInsidePanelRef.current = false;
      }
    };
    panel.addEventListener("focusin", handleFocusIn);
    panel.addEventListener("focusout", handleFocusOut);
    document.addEventListener("pointerdown", handlePointerDownOutside);
    return () => {
      panel.removeEventListener("focusin", handleFocusIn);
      panel.removeEventListener("focusout", handleFocusOut);
      document.removeEventListener("pointerdown", handlePointerDownOutside);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || placement !== "anchored") return;
    closeButtonRef.current?.focus({ preventScroll: true });
  }, [isOpen, placement]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const panel = panelRef.current;
    if (panel === null || !wasFocusInsidePanelRef.current) return;
    const active = document.activeElement;
    if (active instanceof Node && panel.contains(active)) return;
    closeButtonRef.current?.focus({ preventScroll: true });
  }, [history, isOpen, items]);

  useEffect(() => {
    if (!isOpen || placement !== "anchored") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      const panel = panelRef.current;
      const anchor = resolveAnchor();
      const active = document.activeElement;
      const inScope =
        active instanceof Node &&
        ((panel !== null && panel.contains(active)) ||
          (anchor !== null && anchor.contains(active)));
      if (!inScope) return;
      event.preventDefault();
      closePanel(true);
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const panel = panelRef.current;
      const anchor = resolveAnchor();
      if (panel !== null && panel.contains(target)) return;
      if (anchor !== null && anchor.contains(target)) return;
      closePanel(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [closePanel, isOpen, placement, resolveAnchor]);

  const measure = useCallback(() => {
    if (!isOpen || placement !== "anchored") return;
    const panel = panelRef.current;
    if (panel === null) return;
    const next = computeAnchoredPosition(resolveAnchor(), panel.offsetHeight);
    setPosition((prev) =>
      prev !== undefined &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.width === next.width &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next,
    );
  }, [isOpen, placement, resolveAnchor]);

  useLayoutEffect(() => {
    if (!isOpen || placement !== "anchored") return;
    measure();
    window.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : undefined;
    const node = panelRef.current;
    if (observer !== undefined && node !== null) observer.observe(node);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [isOpen, items.length, history.length, measure, placement]);

  if (!isOpen) return null;

  const panelElement = (
    <dialog
      aria-labelledby={titleId}
      className={clsx(
        styles["panel"],
        placement === "anchored" ? styles["anchored"] : styles["inline"],
      )}
      data-notice-panel=""
      data-testid={testIds?.panel}
      id={panelId}
      open
      ref={panelRef}
      style={
        placement === "anchored" && position !== undefined
          ? {
              left: `${position.left}px`,
              top: `${position.top}px`,
              width: `${position.width}px`,
              maxHeight: `${position.maxHeight}px`,
            }
          : undefined
      }
      // constraint: 面の文字を押したときにフォーカスを面へ移し、Escape キーで閉じられるようにする
      tabIndex={-1}
    >
      <div className={styles["header"]}>
        <h2 className={styles["title"]} id={titleId}>
          お知らせ
        </h2>
        <button
          aria-label={closeLabel}
          className={styles["close"]}
          data-focus-ring="inset"
          data-testid={testIds?.close}
          onClick={() => closePanel(true)}
          ref={closeButtonRef}
          type="button"
        >
          <svg
            aria-hidden="true"
            fill="none"
            height={CLOSE_ICON_SIZE_PX}
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.8"
            viewBox="0 0 24 24"
            width={CLOSE_ICON_SIZE_PX}
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <section
        aria-labelledby={titleId}
        className={styles["body"]}
        data-focus-ring="inset"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 縦に送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
        tabIndex={0}
      >
        <h3 className={styles["sectionHeading"]}>今の状態</h3>
        {items.length > 0 ? (
          <ul className={styles["list"]}>
            {items.map((item) => (
              <li className={styles["item"]} key={item.id}>
                <NoticeIcon
                  className={clsx(styles["icon"], iconToneClass[item.kind])}
                  size={ICON_SIZE_PX}
                  tone={item.kind}
                />
                <div className={styles["itemContent"]}>
                  <p className={styles["itemMeta"]}>
                    <em className={clsx(styles["kindLabel"], kindTextClass[item.kind])}>
                      {NOTICE_TONE_LABEL[item.kind]}
                    </em>
                  </p>
                  <p className={styles["itemTitle"]}>{item.title}</p>
                  {item.message !== undefined && (
                    <p className={styles["itemMessage"]}>{item.message}</p>
                  )}
                  {item.action !== undefined && (
                    <button
                      className={styles["actionButton"]}
                      data-focus-ring="outer"
                      onClick={() => {
                        closePanel(true);
                        item.action?.onAction();
                      }}
                      type="button"
                    >
                      {item.action.label}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles["empty"]}>今、知らせることはありません。</p>
        )}

        {history.length > 0 && (
          <>
            <h3 className={styles["sectionHeading"]}>これまでの通知</h3>
            <ul className={styles["list"]}>
              {history.map((entry) => (
                <li className={styles["item"]} key={`${entry.id}-${entry.timestamp ?? ""}`}>
                  <NoticeIcon
                    className={clsx(styles["icon"], iconToneClass[entry.kind])}
                    size={ICON_SIZE_PX}
                    tone={entry.kind}
                  />
                  <div className={styles["itemContent"]}>
                    <p className={styles["itemMeta"]}>
                      <em className={clsx(styles["kindLabel"], kindTextClass[entry.kind])}>
                        {NOTICE_TONE_LABEL[entry.kind]}
                      </em>
                      {entry.timestamp !== undefined && (
                        <time className={styles["timestamp"]}>{entry.timestamp}</time>
                      )}
                    </p>
                    <p className={styles["itemTitle"]}>{entry.title}</p>
                    {entry.message !== undefined && (
                      <p className={styles["itemMessage"]}>{entry.message}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </dialog>
  );

  if (placement === "anchored" && typeof document !== "undefined") {
    return createPortal(panelElement, document.body);
  }
  return panelElement;
}
