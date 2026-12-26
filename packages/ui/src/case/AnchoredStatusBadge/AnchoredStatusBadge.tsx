import { clsx } from "clsx";
import {
  type ReactElement,
  type ReactNode,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { CloseButton } from "../../base/CloseButton/CloseButton";
import { usePopoverDismiss } from "../../base/popover/usePopoverDismiss";
import { useToastRetreat } from "../ToastProvider/ToastProvider";
import styles from "./AnchoredStatusBadge.module.css";

/** 状態の種類。色と印のほかに、バッジの文字で種類を伝える。 */
export type AnchoredStatusTone = "info" | "success" | "warning" | "danger";

export type AnchoredStatusBadgeProps = {
  tone: AnchoredStatusTone;
  /** バッジに出す短い文字。ボタンの名前になる。色だけで状態を伝えないため、必ず渡す。 */
  label: string;
  /** 詳細の題。 */
  title: string;
  /** 詳細の本文。復帰の操作を 1 つだけ置いてよい。 */
  children: ReactNode;
  /** 詳細をバッジのどちらの端にそろえて開くか。帯の左に置くバッジは start にする。 */
  align?: "start" | "end" | undefined;
  /** 詳細の閉じるボタンの読み上げる名前。 */
  closeLabel?: string | undefined;
  /** 詳細の開閉が変わったときに呼ばれる。閉じたときは、バッジへフォーカスを戻す閉じ方だったかを第 2 引数に渡す。 */
  onOpenChange?: ((isOpen: boolean, focusedTrigger?: boolean) => void) | undefined;
  /** バッジと開いた詳細の `data-testid`。 */
  testIds?: { badge: string; panel: string } | undefined;
};

const toneClassName: Record<AnchoredStatusTone, string | undefined> = {
  info: styles["info"],
  success: styles["success"],
  warning: styles["warning"],
  danger: styles["danger"],
};

const VIEWPORT_MARGIN = 8;

/**
 * 続いている状態を、帯の中の押せるバッジで示し、押すとバッジの下に詳細を重ねて開く（packages/ui/adr/floating-toast-and-anchored-notice.md）。
 * 状態が出ても詳細を自分では開かない。バッジは帯のボタンにそろえて 28px の高さにし、触る端末では見た目を 32px、押せる領域を 44×44px にする。
 * 詳細は、はみ出す側を表示の領域の左右 8px の内側まで寄せ、開いている間に画面の幅が変わったら寄せ直す。`ToastProvider` の中では、開いている間 `Toast` を隠す。
 * Escape キーか詳細の閉じるボタンで閉じるとバッジへフォーカスを戻す。詳細の外を押すか、フォーカスが外へ出ても閉じる。
 */
export function AnchoredStatusBadge({
  tone,
  label,
  title,
  children,
  align = "end",
  closeLabel = "詳細を閉じる",
  onOpenChange,
  testIds,
}: AnchoredStatusBadgeProps): ReactElement {
  const panelId = useId();
  const titleId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const retreat = useToastRetreat();
  const handleSetOpen = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next) onOpenChange?.(true);
    },
    [onOpenChange],
  );
  const handleClose = useCallback(
    (focusedTrigger: boolean) => {
      onOpenChange?.(false, focusedTrigger);
    },
    [onOpenChange],
  );
  const { onTriggerClick, onTriggerPointerDown, closeAndFocusTrigger } = usePopoverDismiss({
    isOpen,
    setOpen: handleSetOpen,
    onClose: handleClose,
    rootRef,
    triggerRef: badgeRef,
  });

  useLayoutEffect(() => {
    if (!isOpen || retreat === undefined) return;
    return retreat();
  }, [isOpen, retreat]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const { left, right } = panel.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      setShift((current) => {
        const baseLeft = left - current;
        const baseRight = right - current;
        if (baseLeft < VIEWPORT_MARGIN) return VIEWPORT_MARGIN - baseLeft;
        if (baseRight > viewportWidth - VIEWPORT_MARGIN)
          return viewportWidth - VIEWPORT_MARGIN - baseRight;
        return 0;
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [isOpen]);

  return (
    <span className={styles["root"]} ref={rootRef}>
      <button
        aria-controls={isOpen ? panelId : undefined}
        aria-expanded={isOpen}
        className={clsx(styles["badge"], toneClassName[tone])}
        data-focus-ring="inset"
        data-testid={testIds?.badge}
        onClick={onTriggerClick}
        onPointerDown={onTriggerPointerDown}
        ref={badgeRef}
        type="button"
      >
        {label}
        <svg
          aria-hidden="true"
          className={clsx(styles["chevron"], isOpen && styles["chevronOpen"])}
          height="12"
          viewBox="0 0 16 16"
          width="12"
        >
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
        </svg>
      </button>
      {isOpen && (
        <section
          aria-labelledby={titleId}
          className={clsx(
            styles["panel"],
            align === "start" ? styles["alignStart"] : styles["alignEnd"],
          )}
          data-focus-ring="outer"
          data-testid={testIds?.panel}
          id={panelId}
          ref={panelRef}
          style={shift === 0 ? undefined : { translate: `${shift}px 0` }}
          // constraint: 詳細の文字を押したときに、フォーカスを詳細へ移す。移らないと、フォーカスが body へ移り、focusout で詳細が閉じ、Escape キーも届かない（2026-12-15 に AnchoredStatusBadge.test.tsx の詳細の中を押した後の Escape で確認）
          tabIndex={-1}
        >
          <div className={styles["body"]}>
            <p className={styles["title"]} id={titleId}>
              {title}
            </p>
            <div className={styles["content"]}>{children}</div>
          </div>
          <CloseButton label={closeLabel} onClick={closeAndFocusTrigger} />
        </section>
      )}
    </span>
  );
}
