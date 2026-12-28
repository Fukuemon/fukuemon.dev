import { clsx } from "clsx";

import styles from "./StatusBadge.module.css";

/** 印の種類。neutral は成否を持たない状態（記事の種別など）に使う。 */
export type StatusBadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

/** StatusBadge の props。tone は省くと neutral。押せない印なので、操作は受け付けない。 */
export type StatusBadgeProps = {
  tone?: StatusBadgeTone;
  /** 状態を表す文字。色だけで状態を伝えないため、必ず渡す。 */
  label: string;
  /** compact は文字を 12px にする。コードを動かす画面の HTTP の流れに使う（apps/playground/adr/dense-text-and-targets.md）。 */
  density?: "default" | "compact";
};

const toneClassName: Record<StatusBadgeTone, string | undefined> = {
  neutral: styles["neutral"],
  info: styles["info"],
  success: styles["success"],
  warning: styles["warning"],
  danger: styles["danger"],
};

/**
 * 状態を文字と色で示す印。DADS のラベルを元にする。押せない。
 *
 * @param props - 状態の文字と種類
 * @returns label を入れた `<span>` 要素
 * @example
 * ```tsx
 * <StatusBadge label="200 OK" />
 * ```
 */
export function StatusBadge({ tone = "neutral", label, density = "default" }: StatusBadgeProps) {
  return (
    <span
      className={clsx(
        styles["root"],
        density === "compact" && styles["compact"],
        toneClassName[tone],
      )}
    >
      {label}
    </span>
  );
}
