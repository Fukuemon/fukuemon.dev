import { clsx } from "clsx";
import { type ReactElement, useId } from "react";

import { CloseButton } from "../CloseButton/CloseButton";

/** 知らせの種類。色と印のほかに、題の文で種類を伝える。 */
export type ToastTone = "info" | "success" | "warning" | "danger";

export type ToastProps = {
  tone?: ToastTone | undefined;
  title: string;
  /** 題の下に出す 1〜2 文。 */
  message?: string | undefined;
  /** 閉じるボタンを押したときに呼ぶ。時間がたっても自分では閉じないので、呼ぶ側が消す。 */
  onClose: () => void;
  /** 閉じるボタンの読み上げる名前。 */
  closeLabel?: string | undefined;
  /** 知らせの枠と閉じるボタンの `data-testid`。 */
  testIds?: { toast: string; close: string } | undefined;
};

const iconClassName: Record<ToastTone, string> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

const ICON_PATH: Record<ToastTone, string> = {
  info: "M10 9v5M10 6v1",
  success: "M6 10l3 3 5-6",
  warning: "M10 5v6M10 14v1",
  danger: "M7 7l6 6M13 7l-6 6",
};

/**
 * 操作の結果と一時的な注意を、操作帯の下に重ねて出す、手で閉じる知らせ（packages/ui/adr/floating-toast-and-anchored-notice.md）。
 * 見た目だけを持ち、`role` を付けない。読み上げは `LiveRegion` が行い、1 件だけ出す規則と置き場は `ToastProvider` と `ToastViewport` が持つ。
 */
export function Toast({
  tone = "info",
  title,
  message,
  onClose,
  closeLabel = "知らせを閉じる",
  testIds,
}: ToastProps): ReactElement {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="pointer-events-auto flex w-full animate-fade-in items-start gap-2 rounded-control border border-border-field bg-surface-raised py-1.5 pr-1.5 pl-3 text-text shadow-raised"
      data-testid={testIds?.toast}
    >
      <svg
        aria-hidden="true"
        className={clsx("mt-1.5 shrink-0", iconClassName[tone])}
        height="16"
        viewBox="0 0 20 20"
        width="16"
      >
        <circle cx="10" cy="10" fill="none" r="8.5" stroke="currentColor" strokeWidth="1.5" />
        <path d={ICON_PATH[tone]} fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-1.5">
        <p className="text-body-compact font-bold break-words" id={titleId}>
          {title}
        </p>
        {message !== undefined && <p className="text-body-compact break-words">{message}</p>}
      </div>
      <CloseButton label={closeLabel} onClick={onClose} testId={testIds?.close} />
    </section>
  );
}
