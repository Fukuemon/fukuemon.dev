import { clsx } from "clsx";
import type { ReactNode, SyntheticEvent } from "react";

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

export type TerminalKeyBarProps = {
  /** Enter、⌫、Tab、Esc、矢印、記号のキーを押したとき。 */
  onKey: (key: TerminalKey) => void;
  /** Ctrl、Alt、Shift のうち、次の 1 つの入力と組む待ちにしているもの。 */
  modifiers: TerminalModifiers;
  onModifiersChange: (modifiers: TerminalModifiers) => void;
  /** 「選択」を押したとき。 */
  onSelect: () => void;
  /** 「貼り付け」を押したとき。渡さないと「貼り付け」を出さない。 */
  onPaste?: () => void;
  /** 行の上に出す失敗の文。 */
  message?: ReactNode;
  /** false にすると、マウスで操作する端末でも出す。カタログで見せるときに使う。 */
  touchOnly?: boolean;
  testIds?: {
    bar?: string;
    select?: string;
    paste?: string;
    ctrl?: string;
    alt?: string;
    shift?: string;
    message?: string;
  };
};

// constraint: 押してもフォーカスを端末の入力欄に残す。フォーカスが移ると、スマホのキーボードが閉じる
const preventDefault = (event: SyntheticEvent) => event.preventDefault();
const keepFocus = { onMouseDown: preventDefault, onPointerDown: preventDefault };

const keyClassName =
  "flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-control-compact px-3 font-mono text-label-compact text-text focus-visible:focus-ring-inset";

/**
 * 端末の下に置く、スマホのキーボードに無いキーの行。触る端末（pointer: coarse）だけに出す。
 * 収まらないキーは、行を横に送って出す。キーを押した結果の文字の列は、呼ぶ側が決める。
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
}: TerminalKeyBarProps) {
  return (
    <div
      className={clsx(
        "shrink-0 flex-col border-t border-border bg-surface-pane",
        touchOnly ? "hidden pointer-coarse:flex" : "flex",
      )}
      data-testid={testIds?.bar}
    >
      {message !== undefined && (
        <p
          className="px-3 py-1.5 text-label-compact text-danger"
          data-testid={testIds?.message}
          role="alert"
        >
          {message}
        </p>
      )}
      <fieldset className="flex min-w-0 gap-1.5 overflow-x-auto px-2 py-1.5">
        <legend className="sr-only">補助のキー</legend>
        <button
          {...keepFocus}
          className={clsx(keyClassName, "bg-surface-pane-subtle")}
          data-testid={testIds?.select}
          onClick={onSelect}
          type="button"
        >
          選択
        </button>
        {onPaste && (
          <button
            {...keepFocus}
            className={clsx(keyClassName, "bg-surface-pane-subtle")}
            data-testid={testIds?.paste}
            onClick={onPaste}
            type="button"
          >
            貼り付け
          </button>
        )}
        {MODIFIERS.map(({ modifier, label }) => (
          <button
            {...keepFocus}
            aria-pressed={modifiers[modifier]}
            className={clsx(
              keyClassName,
              modifiers[modifier]
                ? "bg-primary-surface underline decoration-2 underline-offset-4"
                : "bg-surface-pane-subtle",
            )}
            data-testid={testIds?.[modifier]}
            key={modifier}
            onClick={() => onModifiersChange({ ...modifiers, [modifier]: !modifiers[modifier] })}
            type="button"
          >
            {label}
          </button>
        ))}
        {KEYS.map((item) => (
          <button
            {...keepFocus}
            aria-label={item.name}
            className={clsx(keyClassName, "bg-surface-pane-subtle")}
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
