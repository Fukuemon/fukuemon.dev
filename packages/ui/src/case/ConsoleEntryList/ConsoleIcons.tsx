import { clsx } from "clsx";

import type { ConsoleLevel } from "./ConsoleEntryList";
import styles from "./ConsoleEntryList.module.css";

const ICON_CLASS_NAME: Record<ConsoleLevel, string | undefined> = {
  debug: styles["iconDebug"],
  log: styles["iconLog"],
  info: styles["iconInfo"],
  warn: styles["iconWarn"],
  error: styles["iconError"],
};

/** ログレベルの印。色を見分けられなくても区別できるように、形を変える。log は印を描かず、幅だけを空ける。 */
export function LevelIcon({ level }: { level: ConsoleLevel }) {
  return (
    <svg
      aria-hidden="true"
      className={clsx(styles["icon"], ICON_CLASS_NAME[level])}
      fill="none"
      height="14"
      stroke="currentColor"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width="14"
    >
      {level === "debug" && (
        <g fill="currentColor" stroke="none">
          <circle cx="4" cy="8" r="1.25" />
          <circle cx="8" cy="8" r="1.25" />
          <circle cx="12" cy="8" r="1.25" />
        </g>
      )}
      {level === "info" && (
        <>
          <circle cx="8" cy="8" r="6.5" />
          <path d="M8 7v4.5M8 4.5v1" />
        </>
      )}
      {level === "warn" && <path d="M8 1.5l6.5 12.5h-13zM8 6v4M8 11.5v1" />}
      {level === "error" && (
        <>
          <circle cx="8" cy="8" r="6.5" />
          <path d="M5.5 5.5l5 5M10.5 5.5l-5 5" />
        </>
      )}
    </svg>
  );
}

/** 押した状態の印。色のほかに、枠の中の印の有無で、表示しているかを示す。 */
export function CheckIcon({ isChecked }: { isChecked: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={styles["icon"]}
      fill="none"
      height="14"
      stroke="currentColor"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width="14"
    >
      <rect height="13" width="13" x="1.5" y="1.5" />
      {isChecked && <path d="M4.5 8l2.5 2.5 4.5-5" strokeWidth="2" />}
    </svg>
  );
}
