import { clsx } from "clsx";
import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { CloseButton } from "../../base/Toast/CloseButton";
import { useToastRetreat } from "../ToastProvider/ToastProvider";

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
  align?: "start" | "end";
  /** 詳細の閉じるボタンの読み上げる名前。 */
  closeLabel?: string;
  /** バッジと開いた詳細の `data-testid`。 */
  testIds?: { badge: string; panel: string } | undefined;
};

const toneClassName: Record<AnchoredStatusTone, string> = {
  info: "border-info bg-info-surface",
  success: "border-success bg-success-surface",
  warning: "border-warning bg-warning-surface",
  danger: "border-danger bg-danger-surface",
};

const VIEWPORT_MARGIN = 8;

/**
 * 続いている状態を、帯の中の押せるバッジで示し、押すとバッジの下に詳細を重ねて開く（packages/ui/adr/floating-toast-and-anchored-notice.md）。
 * 状態が出ても詳細を自分では開かない。バッジは帯のボタンにそろえて 28px の高さにし、触る端末では見た目を 32px、押せる領域を 44×44px にする。
 * 詳細は、はみ出す側を表示の領域の左右 8px の内側まで寄せる。`ToastProvider` の中では、開いている間 `Toast` を隠す。
 * Escape キーか詳細の閉じるボタンで閉じるとバッジへフォーカスを戻す。詳細の外を押すか、フォーカスが外へ出ても閉じる。
 */
export function AnchoredStatusBadge({
  tone,
  label,
  title,
  children,
  align = "end",
  closeLabel = "詳細を閉じる",
  testIds,
}: AnchoredStatusBadgeProps): ReactElement {
  const panelId = useId();
  const titleId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const openAtPress = useRef<boolean | undefined>(undefined);
  const retreat = useToastRetreat();

  const closeAndFocusBadge = () => {
    setOpen(false);
    badgeRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!isOpen || retreat === undefined) return;
    return retreat();
  }, [isOpen, retreat]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) {
      setShift(0);
      return;
    }
    const { left, right } = panel.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    if (left < VIEWPORT_MARGIN) setShift(VIEWPORT_MARGIN - left);
    else if (right > viewportWidth - VIEWPORT_MARGIN)
      setShift(viewportWidth - VIEWPORT_MARGIN - right);
  }, [isOpen]);

  useEffect(() => {
    const root = rootRef.current;
    if (!isOpen || !root) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      setOpen(false);
      badgeRef.current?.focus();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!root.contains(event.relatedTarget as Node | null)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, [isOpen]);

  return (
    <span className="relative inline-flex" ref={rootRef}>
      <button
        aria-controls={isOpen ? panelId : undefined}
        aria-expanded={isOpen}
        className={clsx(
          "relative inline-flex h-7 cursor-pointer items-center gap-1 border px-1.5 text-compact whitespace-nowrap text-text hover:underline focus-visible:focus-ring-inset aria-expanded:forced-on-row",
          "pointer-coarse:h-8 pointer-coarse:min-w-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-2",
          toneClassName[tone],
        )}
        data-testid={testIds?.badge}
        // constraint: WebKit は押したボタンにフォーカスを移さず、詳細の focusout で閉じた後の click で開き直すので、ポインターの click は押した時点の開閉で切り替える（HelpButton と同じ。2026-12-15 に HelpButton.test.tsx の WebKit の順の再現で確認）
        onClick={(event) => {
          setOpen(!(event.detail > 0 ? (openAtPress.current ?? isOpen) : isOpen));
          openAtPress.current = undefined;
        }}
        onPointerDown={() => {
          openAtPress.current = isOpen;
        }}
        ref={badgeRef}
        type="button"
      >
        {label}
        <svg
          aria-hidden="true"
          className={clsx("shrink-0", isOpen && "rotate-180")}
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
            "absolute top-full z-20 mt-1 flex w-72 pointer-coarse:mt-2 animate-fade-in items-start gap-2 rounded-control border border-border-field bg-surface-raised py-1.5 pr-1.5 pl-3 text-text shadow-raised focus-visible:focus-ring",
            align === "start" ? "left-0" : "right-0",
          )}
          data-testid={testIds?.panel}
          id={panelId}
          ref={panelRef}
          style={shift === 0 ? undefined : { translate: `${shift}px 0` }}
          // constraint: 詳細の文字を押したときに、フォーカスを詳細へ移す。移らないと、フォーカスが body へ移り、focusout で詳細が閉じ、Escape キーも届かない（2026-12-15 に AnchoredStatusBadge.test.tsx の詳細の中を押した後の Escape で確認）
          tabIndex={-1}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1 py-1.5">
            <p className="text-body-compact font-bold break-words" id={titleId}>
              {title}
            </p>
            <div className="text-body-compact break-words">{children}</div>
          </div>
          <CloseButton label={closeLabel} onClick={closeAndFocusBadge} />
        </section>
      )}
    </span>
  );
}
