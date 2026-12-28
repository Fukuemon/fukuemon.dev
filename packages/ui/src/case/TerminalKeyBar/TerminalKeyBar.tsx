import { clsx } from "clsx";
import type { ReactNode, SyntheticEvent } from "react";

import type { ElementMark } from "../../base/element-mark";
import styles from "./TerminalKeyBar.module.css";

/** 補助のキーの行で、端末に送るキー。修飾のキー、「選択」、「貼り付け」は別の操作なので含めない。 */
export type TerminalKey =
  | "Enter"
  | "Backspace"
  | "Tab"
  | "Escape"
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight"
  | "|"
  | "/"
  | "~"
  | "-";

/** 次の 1 つの入力と組む待ちにしている修飾のキー。 */
export type TerminalModifiers = { ctrl: boolean; alt: boolean; shift: boolean };

type Modifier = keyof TerminalModifiers;

const MODIFIERS: { modifier: Modifier; label: string }[] = [
  { modifier: "ctrl", label: "Ctrl" },
  { modifier: "alt", label: "Alt" },
  { modifier: "shift", label: "Shift" },
];

const KEYS: { key: TerminalKey; label: string; name?: string }[] = [
  { key: "Enter", label: "Enter" },
  { key: "Backspace", label: "⌫", name: "後ろの 1 文字を消す" },
  { key: "Tab", label: "Tab" },
  { key: "Escape", label: "Esc" },
  { key: "ArrowUp", label: "↑", name: "上の矢印" },
  { key: "ArrowDown", label: "↓", name: "下の矢印" },
  { key: "ArrowLeft", label: "←", name: "左の矢印" },
  { key: "ArrowRight", label: "→", name: "右の矢印" },
  { key: "|", label: "|" },
  { key: "/", label: "/" },
  { key: "~", label: "~" },
  { key: "-", label: "-" },
];

/** 端末の補助のキーの行の props。待ちにしている修飾は呼ぶ側が持つ。 */
export type TerminalKeyBarProps = {
  /** Enter、⌫、Tab、Esc、矢印、記号のキーを押したとき。 */
  onKey: (key: TerminalKey) => void;
  /** Ctrl、Alt、Shift のうち、次の 1 つの入力と組む待ちにしているもの。 */
  modifiers: TerminalModifiers;
  onModifiersChange: (modifiers: TerminalModifiers) => void;
  /** 「選択」を押したとき。 */
  onSelect: () => void;
  /** 「貼り付け」を押したとき。渡さないと「貼り付け」を出さない。 */
  onPaste?: (() => void) | undefined;
  /** 行の上に出す失敗の文。 */
  message?: ReactNode | undefined;
  /** false にすると、マウスで操作する端末でも出す。カタログで見せるときに使う。 */
  touchOnly?: boolean | undefined;
  testIds?:
    | {
        bar?: string;
        select?: string;
        paste?: string;
        ctrl?: string;
        alt?: string;
        shift?: string;
        message?: string;
      }
    | undefined;
  /** `testIds` と同じ要素に付ける、画面仕様書の構成要素の目印。 */
  marks?:
    | {
        bar?: ElementMark | undefined;
        select?: ElementMark | undefined;
        paste?: ElementMark | undefined;
        ctrl?: ElementMark | undefined;
        alt?: ElementMark | undefined;
        shift?: ElementMark | undefined;
        message?: ElementMark | undefined;
      }
    | undefined;
};

// constraint: 押してもフォーカスを端末の入力欄に残す。フォーカスが移ると、スマホのキーボードが閉じる
const preventDefault = (event: SyntheticEvent) => event.preventDefault();
const keepFocus = { onMouseDown: preventDefault, onPointerDown: preventDefault };

/**
 * 端末の下に置く、スマホのキーボードに無いキーの行。触る端末（pointer: coarse）だけに出す。
 * 収まらないキーは、行を横に送って出す。キーを押した結果の文字の列は、呼ぶ側が決める。
 *
 * @param props - キーを押したときの操作と、待ちにしている修飾
 * @returns 補助のキーの行の `<div>` 要素。touchOnly が true でも要素は描き、触る端末以外では CSS で隠す
 * @example
 * ```tsx
 * <TerminalKeyBar modifiers={modifiers} onModifiersChange={setModifiers} onKey={send} onSelect={openText} />
 * ```
 */
export function TerminalKeyBar({
  onKey,
  modifiers,
  onModifiersChange,
  onSelect,
  onPaste,
  message,
  touchOnly = true,
  testIds,
  marks,
}: TerminalKeyBarProps) {
  return (
    <div
      className={clsx(styles["bar"], touchOnly ? styles["barTouchOnly"] : styles["barAlways"])}
      data-testid={testIds?.bar}
      data-toast-avoid="bottom"
      {...marks?.bar}
    >
      {message !== undefined && (
        <p
          className={styles["message"]}
          data-testid={testIds?.message}
          role="alert"
          {...marks?.message}
        >
          {message}
        </p>
      )}
      <fieldset className={styles["keys"]}>
        <legend className={styles["srOnly"]}>補助のキー</legend>
        <button
          {...keepFocus}
          className={styles["key"]}
          data-focus-ring="inset"
          data-testid={testIds?.select}
          onClick={onSelect}
          type="button"
          {...marks?.select}
        >
          選択
        </button>
        {onPaste && (
          <button
            {...keepFocus}
            className={styles["key"]}
            data-focus-ring="inset"
            data-testid={testIds?.paste}
            onClick={onPaste}
            type="button"
            {...marks?.paste}
          >
            貼り付け
          </button>
        )}
        {MODIFIERS.map(({ modifier, label }) => (
          <button
            {...keepFocus}
            aria-pressed={modifiers[modifier]}
            className={styles["key"]}
            data-focus-ring="inset"
            data-testid={testIds?.[modifier]}
            key={modifier}
            onClick={() => onModifiersChange({ ...modifiers, [modifier]: !modifiers[modifier] })}
            type="button"
            {...marks?.[modifier]}
          >
            {label}
          </button>
        ))}
        {KEYS.map((item) => (
          <button
            {...keepFocus}
            aria-label={item.name}
            className={styles["key"]}
            data-focus-ring="inset"
            key={item.key}
            onClick={() => onKey(item.key)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
