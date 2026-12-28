import { clsx } from "clsx";
import { type ReactElement, useEffect, useEffectEvent, useId, useRef } from "react";

import { NOTICE_TONE_LABEL, NoticeIcon, type ToastTone } from "./NoticeIcon";
import styles from "./Toast.module.css";

export type { ToastTone } from "./NoticeIcon";

/** Toast の「取り消す」の操作ボタン。 */
export type ToastUndoAction = {
  /** 操作ボタンの表示ラベル。省くと「取り消す」になる。 */
  label?: string | undefined;
  /** 操作ボタンを押したときに呼ぶ。 */
  onAction: () => void;
};

/** 失敗の Toast に置く、復帰の操作ボタン。 */
export type ToastFailureAction = {
  /** 操作ボタンの表示ラベル。 */
  label: string;
  /** 操作ボタンを押したときに呼ぶ。押しても Toast は閉じないので、呼ぶ側が結果に応じて消す。 */
  onAction: () => void;
};

/** Toast に置ける操作ボタンは 1 つだけで、「取り消す」か、失敗の復帰の操作のどちらかである。 */
export type ToastButtons =
  | { undo?: ToastUndoAction | undefined; action?: never }
  | { action: ToastFailureAction; undo?: never };

/** 通知の枠と各ボタンの `data-testid`。 */
export type ToastTestIds = {
  toast?: string | undefined;
  close?: string | undefined;
  undo?: string | undefined;
  action?: string | undefined;
};

/** 通知 1 件の表示の props。表示の時間は持たず、呼ぶ側が管理する。 */
export type ToastProps = ToastButtons & {
  tone?: ToastTone | undefined;
  title: string;
  /** 題の下に出す 1〜2 文。本文があると角丸は 18px、題だけなら 24px になる。 */
  message?: string | undefined;
  /** 閉じるボタンを押したときに呼ぶ。省くと閉じるボタンを出さない。 */
  onClose?: (() => void) | undefined;
  /** 閉じるボタンの読み上げる名前。 */
  closeLabel?: string | undefined;
  /** 知らせの枠と各ボタンの `data-testid`。 */
  testIds?: ToastTestIds | undefined;
  /** ポインタが入ったときの通知（時間計測の停止に使う）。 */
  onPointerEnter?: (() => void) | undefined;
  /** ポインタが離れたときの通知（時間計測の再開に使う）。 */
  onPointerLeave?: (() => void) | undefined;
  /** 内部へフォーカスが入ったときの通知（時間計測の停止に使う）。 */
  onFocus?: (() => void) | undefined;
  /** 内部からフォーカスが離れたときの通知（時間計測の再開に使う）。 */
  onBlur?: ((event: globalThis.FocusEvent) => void) | undefined;
};

const toneClassName: Readonly<Record<ToastTone, string | undefined>> = {
  info: styles["info"],
  success: styles["success"],
  warning: styles["warning"],
  danger: styles["danger"],
};

const TOAST_ICON_SIZE_PX = 20;
const CLOSE_ICON_SIZE_PX = 18;

/**
 * 下端の状態の行の上に暗い帯で 1 件だけ出す通知（packages/ui/adr/floating-toast-and-anchored-notice.md）。
 * 見た目だけを持ち、`role="alert"` や `role="status"` を付けない。
 * 読み上げは `LiveRegion` が行い、1 件だけ出す規則、時間制御、置き場は `ToastProvider` と `ToastViewport` が持つ。
 *
 * @param props - 種類、題、本文、操作ボタン、イベント
 * @returns Toast の section 要素
 *
 * @example
 * ```tsx
 * <Toast title="削除しました" onClose={close} />
 * ```
 */
export function Toast({
  tone = "info",
  title,
  message,
  onClose,
  undo,
  action,
  closeLabel = "知らせを閉じる",
  testIds,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
}: ToastProps): ReactElement {
  const titleId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const hasButtons = undo !== undefined || action !== undefined || onClose !== undefined;

  const handlePointerEnter = useEffectEvent(() => onPointerEnter?.());
  const handlePointerLeave = useEffectEvent(() => onPointerLeave?.());
  const handleFocus = useEffectEvent(() => onFocus?.());
  const handleBlur = useEffectEvent((event: globalThis.FocusEvent) => onBlur?.(event));

  useEffect(() => {
    const node = rootRef.current;
    if (node === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    node.addEventListener("pointerenter", handlePointerEnter, { signal });
    node.addEventListener("pointerleave", handlePointerLeave, { signal });
    node.addEventListener("focusin", handleFocus, { signal });
    node.addEventListener("focusout", handleBlur, { signal });
    return () => controller.abort();
  }, []);

  return (
    <section
      aria-labelledby={titleId}
      className={clsx(
        styles["root"],
        message !== undefined && styles["withMessage"],
        toneClassName[tone],
      )}
      data-testid={testIds?.toast}
      data-toast-tone={tone}
      ref={rootRef}
      tabIndex={-1}
    >
      <NoticeIcon className={styles["icon"]} size={TOAST_ICON_SIZE_PX} tone={tone} />
      <div className={clsx(styles["text"], !hasButtons && styles["textOnly"])}>
        <p className={styles["title"]} id={titleId}>
          <span className={styles["srOnly"]}>{NOTICE_TONE_LABEL[tone]}: </span>
          {title}
        </p>
        {message !== undefined && <p className={styles["message"]}>{message}</p>}
      </div>
      {undo !== undefined && (
        <button
          className={styles["action"]}
          data-focus-ring="toast"
          data-testid={testIds?.undo}
          onClick={undo.onAction}
          type="button"
        >
          {undo.label ?? "取り消す"}
        </button>
      )}
      {action !== undefined && (
        <button
          className={styles["action"]}
          data-focus-ring="toast"
          data-testid={testIds?.action}
          data-toast-action=""
          onClick={action.onAction}
          type="button"
        >
          {action.label}
        </button>
      )}
      {onClose !== undefined && (
        <button
          aria-label={closeLabel}
          className={styles["close"]}
          data-focus-ring="toast"
          data-testid={testIds?.close}
          onClick={onClose}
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
      )}
    </section>
  );
}
