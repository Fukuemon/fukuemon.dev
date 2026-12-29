import type { VsCodeTheme } from "@fukuemon/ui";
import {
  type ReactNode,
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";

import type { CommandLog } from "../session/launch/log-terminal.adapter";
import type { LogColor, LogLine, LogSpan } from "../session/launch/log-lines.logic";
import { paletteHex } from "./terminal-palette.logic";
import styles from "./LogView.module.css";

const ANSI = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"] as const;
/** 0 からこの番号の前までが、テーマの色である。 */
const THEME_COLORS = ANSI.length + ANSI.length;
const ERROR_MARK = (
  <svg aria-label="エラー" height="15" role="img" viewBox="0 0 24 24" width="15">
    <circle cx="12" cy="12" fill="none" r="8" stroke="currentColor" strokeWidth="2" />
    <path
      d="M12 7.8v5M12 16h.01"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2"
    />
  </svg>
);
const MARKS: Record<LogLine["kind"], ReactNode> = { command: "$", error: ERROR_MARK, output: "" };
/** 末尾からこの距離（px）以内を見ているときは、行が増えたら末尾に合わせる。 */
const FOLLOW_DISTANCE = 30;

const themeColor = (theme: VsCodeTheme, color: LogColor | undefined) => {
  if (color === undefined || typeof color === "string") return color;
  if (color >= THEME_COLORS) return paletteHex(color);
  const name = ANSI[color % ANSI.length];
  return theme.colors[`terminal.ansi${color < ANSI.length ? "" : "Bright"}${name}`];
};

const spanStyle = (theme: VsCodeTheme, { color, background, bold }: LogSpan) => {
  // constraint: xterm.js の端末は、太字の 0〜7 番の色を明るい色で出す(drawBoldTextInBrightColors の既定)
  const brightened =
    bold && typeof color === "number" && color < ANSI.length ? color + ANSI.length : color;
  return {
    color: themeColor(theme, brightened),
    backgroundColor: themeColor(theme, background),
  };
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

const CLOCK = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** 1 行。出力が届いても、変わらない行は描き直さない。 */
const Line = memo(function Line({ line, theme }: { line: LogLine; theme: VsCodeTheme }) {
  return (
    <div className={styles["line"]} data-kind-of-line={line.kind}>
      <time className={styles["time"]}>
        <span className={styles["clock"]}>{CLOCK.format(line.time)}</span>
      </time>
      <span className={styles["mark"]}>{MARKS[line.kind]}</span>
      <span className={styles["text"]}>
        {withOffsets(line.spans).map(([offset, span]) => (
          <span data-bold={span.bold ? "" : undefined} key={offset} style={spanStyle(theme, span)}>
            {span.text}
          </span>
        ))}
      </span>
    </div>
  );
});

/** 更新の通知を、描画の 1 コマにつき 1 回にまとめる。 */
const perFrame = (subscribe: CommandLog["subscribe"]) => (listener: () => void) => {
  let frame: number | undefined;
  const unsubscribe = subscribe(() => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      listener();
    });
  });
  return () => {
    unsubscribe();
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
};

/** ログの行を並べる。選んでコピーすると出力の本文だけになり、入力は受けない。 */
export function LogView({ log, theme }: { log: CommandLog; theme: VsCodeTheme }) {
  const subscribe = useMemo(() => perFrame(log.subscribe), [log]);
  const lines = useSyncExternalStore(subscribe, log.getSnapshot);
  const rootRef = useRef<HTMLDivElement>(null);
  const followsRef = useRef(true);
  const scrollTopRef = useRef(0);
  const logRef = useRef(log);
  // constraint: 実行環境を起動し直すと別のログになる。前のログの読み返しの位置は持ち越さない。Activity で見せ直すと Effect が動き直すので、前のログと比べる
  useLayoutEffect(() => {
    if (logRef.current === log) return;
    logRef.current = log;
    followsRef.current = true;
  }, [log]);
  // constraint: Activity と hidden 属性は display: none で隠す。見せ直したときは読み返しの位置を戻し、追っているなら隠した間に増えた行の末尾に合わせる
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    if (!followsRef.current) root.scrollTop = scrollTopRef.current;
    const observer = new ResizeObserver(() => {
      if (followsRef.current) root.scrollTop = root.scrollHeight;
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root && followsRef.current) root.scrollTop = root.scrollHeight;
  }, [lines]);
  return (
    <div
      aria-label="ログ"
      // constraint: role="log" は既定で追加の行を読み上げる。失敗は通知で伝えるので、出力は読み上げない
      aria-live="off"
      className={styles["root"]}
      data-testid="playground-code-log-lines"
      onScroll={({ currentTarget: root }) => {
        // constraint: 隠す直前のスクロールの通知は、隠した後に寸法と位置が 0 で届く。表示領域が無い間の通知は、読み返しの位置と追う状態に使わない
        if (root.clientHeight === 0) return;
        scrollTopRef.current = root.scrollTop;
        followsRef.current =
          root.scrollHeight - root.scrollTop - root.clientHeight <= FOLLOW_DISTANCE;
      }}
      ref={rootRef}
      role="log"
      tabIndex={0}
    >
      {lines.map((line) => (
        <Line key={line.id} line={line} theme={theme} />
      ))}
    </div>
  );
}
