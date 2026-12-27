import { type ElementMark, NoticeCountButton } from "@fukuemon/ui";
import type { ReactNode } from "react";

import styles from "./StatusBarFrame.module.css";

/**
 * 画面の下端の状態の行。右端に通知の件数のボタンを置く。通知が無くても行は残し、下の要素の位置を動かさない。
 * 件数のボタンは戻し先として 1 つだけ登録するので、1 つの画面に 1 つだけ置く。
 */
export function StatusBarFrame({
  children,
  mark,
}: {
  /** 左側に並べる内容（カーソルの位置など）。 */
  children?: ReactNode;
  mark?: ElementMark | undefined;
}) {
  return (
    <div
      className={styles["root"]}
      data-testid="playground-code-status-bar"
      data-toast-avoid="bottom"
      {...mark}
    >
      <div className={styles["details"]}>{children}</div>
      <NoticeCountButton testId="playground-code-notice-count" />
    </div>
  );
}
