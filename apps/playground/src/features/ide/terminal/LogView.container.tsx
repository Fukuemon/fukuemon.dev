import type { VsCodeTheme } from "@fukuemon/ui";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import type { CommandLog } from "../session/launch/log-terminal.adapter";
import type { LogLine, LogSpan } from "../session/launch/log-lines.logic";
import styles from "./LogView.module.css";

const ANSI = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"] as const;
const MARKS: Record<LogLine["kind"], string> = { command: "$", error: "!", output: "" };
/** 末尾からこの距離（px）以内を見ているときは、行が増えたら末尾に合わせる。 */
const FOLLOW_DISTANCE = 30;

const spanColor = (theme: VsCodeTheme, { color }: LogSpan) => {
  if (color === undefined) return undefined;
  const name = ANSI[color % ANSI.length];
  return theme.colors[`terminal.ansi${color < ANSI.length ? "" : "Bright"}${name}`];
};

/** 並びごとに、行の先頭からの文字の位置を添える。 */
const withOffsets = (spans: readonly LogSpan[]) => {
  let offset = 0;
  return spans.map((span) => {
    const entry = [offset, span] as const;
    offset += span.text.length;
    return entry;
  });
};

const clock = (time: number) => new Date(time).toLocaleTimeString("en-GB");

/** ログの行を並べる。文字はそのまま選んでコピーでき、入力は受けない。 */
export function LogView({ log, theme }: { log: CommandLog; theme: VsCodeTheme }) {
  const lines = useSyncExternalStore(log.subscribe, log.getSnapshot);
  const rootRef = useRef<HTMLDivElement>(null);
  const followsRef = useRef(true);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root && followsRef.current) root.scrollTop = root.scrollHeight;
  }, [lines]);
  return (
    <div
      aria-label="ログ"
      className={styles["root"]}
      data-testid="playground-code-log-lines"
      onScroll={({ currentTarget: root }) => {
        followsRef.current =
          root.scrollHeight - root.scrollTop - root.clientHeight <= FOLLOW_DISTANCE;
      }}
      ref={rootRef}
      role="log"
      tabIndex={0}
    >
      {lines.map((line) => (
        <div className={styles["line"]} data-kind-of-line={line.kind} key={line.id}>
          <time className={styles["time"]}>{clock(line.time)}</time>
          <span className={styles["mark"]}>{MARKS[line.kind]}</span>
          <span className={styles["text"]}>
            {withOffsets(line.spans).map(([offset, span]) => (
              <span
                data-bold={span.bold ? "" : undefined}
                key={offset}
                style={{ color: spanColor(theme, span) }}
              >
                {span.text}
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}
