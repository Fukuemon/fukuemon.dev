import { clsx } from "clsx";
import { type ReactElement, useId } from "react";

import { CloseButton } from "../CloseButton/CloseButton";
import styles from "./Toast.module.css";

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

const toneClassName: Record<ToastTone, string | undefined> = {
  info: styles["info"],
  success: styles["success"],
  warning: styles["warning"],
  danger: styles["danger"],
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
      className={clsx(styles["root"], toneClassName[tone])}
      data-testid={testIds?.toast}
    >
      <svg aria-hidden="true" className={styles["icon"]} height="16" viewBox="0 0 20 20" width="16">
        <circle cx="10" cy="10" fill="none" r="8.5" stroke="currentColor" strokeWidth="1.5" />
        <path d={ICON_PATH[tone]} fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <div className={styles["text"]}>
        <p className={styles["title"]} id={titleId}>
          {title}
        </p>
        {message !== undefined && <p className={styles["message"]}>{message}</p>}
      </div>
      <CloseButton label={closeLabel} onClick={onClose} testId={testIds?.close} />
    </section>
  );
}
