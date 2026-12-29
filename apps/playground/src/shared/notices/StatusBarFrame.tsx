import { type ElementMark, NoticeCountButton } from "@fukuemon/ui";
import type { ReactNode } from "react";

import { useTyping } from "../layout/typing";
import { useLayoutMode } from "../layout/useLayoutMode";
import styles from "./StatusBarFrame.module.css";

/**
 * 画面の下端の状態の行。右端に通知の件数のボタンを置く。通知が無くても行は残し、下の要素の位置を動かさない。
 * 画面のキーボードで入力している間は隠す。
 * 件数のボタンは戻し先として 1 つだけ登録するので、1 つの画面に 1 つだけ置く。
 */
export function StatusBarFrame({
  children,
  embedded,
  mark,
}: {
  /** 記事に埋め込んだ枠では true にする。 */
  embedded: boolean;
  /** 左側に並べる内容（カーソルの位置など）。 */
  children?: ReactNode;
  mark?: ElementMark | undefined;
}) {
  const mode = useLayoutMode();
  const { typing } = useTyping();
  // constraint: 行が画面か枠の下端にある配置は、触る端末で件数のボタンの押せる領域が下で切れないように、行を高くする。下にタブがある配置は高くしない
  const atEdge = embedded || mode !== "narrow";
  return (
    <div
      className={styles["root"]}
      data-edge={atEdge || undefined}
      data-testid="playground-code-status-bar"
      data-toast-avoid="bottom"
      hidden={typing}
      {...mark}
    >
      <div className={styles["details"]}>{children}</div>
      <NoticeCountButton testId="playground-code-notice-count" />
    </div>
  );
}
