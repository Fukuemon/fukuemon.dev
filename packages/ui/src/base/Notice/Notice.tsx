import { clsx } from "clsx";
import type { ReactNode } from "react";

import styles from "./Notice.module.css";

const COMPACT_ICON_SIZE_PX = 16;
const ICON_SIZE_PX = 20;

/** 知らせの種類。色と印のほかに、題の文で種類を伝える。 */
export type NoticeTone = "info" | "success" | "warning" | "danger";

/** Notice の props。tone は省くと info で、isAlert を省くと出た時点の読み上げをしない。 */
export type NoticeProps = {
  tone?: NoticeTone;
  title: string;
  children?: ReactNode;
  /** true のときは `role="alert"` にし、出た時点で読み上げる。実行のエラーのように、後から出す知らせに使う。 */
  isAlert?: boolean;
  /** compact は、余白を 8px、題と本文を 13px、印を 16px にする。コードを動かす画面の領域の中に使う（apps/playground/adr/dense-text-and-targets.md）。 */
  density?: "default" | "compact";
};

const toneClassName: Record<NoticeTone, string | undefined> = {
  info: styles["info"],
  success: styles["success"],
  warning: styles["warning"],
  danger: styles["danger"],
};

const ICON_PATH: Record<NoticeTone, string> = {
  info: "M10 9v5M10 6v1",
  success: "M6 10l3 3 5-6",
  warning: "M10 5v6M10 14v1",
  danger: "M7 7l6 6M13 7l-6 6",
};

/**
 * 題と本文を持つ注意の枠。DADS のノティフィケーションバナーを元にする。
 * 記事の注意書きは、ページを開いたときに読み上げると本文の流れを切るので、`role` を付けない。
 *
 * @param props - 知らせの種類、題、本文
 * @returns 印と題を持つ `<div>` 要素。children を省くと、本文の領域を描かない
 * @example
 * ```tsx
 * <Notice title="保存できません" isAlert>時間を置いて、もう一度保存してください。</Notice>
 * ```
 */
export function Notice({
  tone = "info",
  title,
  children,
  isAlert = false,
  density = "default",
}: NoticeProps) {
  const isCompact = density === "compact";
  return (
    <div
      className={clsx(styles["root"], isCompact && styles["compact"], toneClassName[tone])}
      role={isAlert ? "alert" : undefined}
    >
      <svg
        aria-hidden="true"
        className={styles["icon"]}
        height={isCompact ? COMPACT_ICON_SIZE_PX : ICON_SIZE_PX}
        viewBox="0 0 20 20"
        width={isCompact ? COMPACT_ICON_SIZE_PX : ICON_SIZE_PX}
      >
        <circle cx="10" cy="10" fill="none" r="8.5" stroke="currentColor" strokeWidth="1.5" />
        <path d={ICON_PATH[tone]} fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <div className={styles["text"]}>
        <p className={styles["title"]}>{title}</p>
        {children !== undefined && <div className={styles["body"]}>{children}</div>}
      </div>
    </div>
  );
}
