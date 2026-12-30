import type { PointerEvent, ReactNode, SyntheticEvent } from "react";

import type { ElementMark } from "../../base/element-mark";
import styles from "./EditorKeyBar.module.css";

/** エディタの補助のキーの行で押すキー。 */
export type EditorKey =
  | "Tab"
  | "("
  | ")"
  | "{"
  | "}"
  | '"'
  | "'"
  | ";"
  | "="
  | "<"
  | ">"
  | "/"
  | "_"
  | "ArrowLeft"
  | "ArrowRight"
  | "ArrowUp"
  | "ArrowDown"
  | "Undo";

const KEYS: { key: EditorKey; label: string; name?: string }[] = [
  { key: "Tab", label: "Tab" },
  { key: "(", label: "(" },
  { key: ")", label: ")" },
  { key: "{", label: "{" },
  { key: "}", label: "}" },
  { key: '"', label: '"' },
  { key: "'", label: "'" },
  { key: ";", label: ";" },
  { key: "=", label: "=" },
  { key: "<", label: "<" },
  { key: ">", label: ">" },
  { key: "/", label: "/" },
  { key: "_", label: "_" },
  { key: "ArrowLeft", label: "←", name: "左の矢印" },
  { key: "ArrowRight", label: "→", name: "右の矢印" },
  { key: "ArrowUp", label: "↑", name: "上の矢印" },
  { key: "ArrowDown", label: "↓", name: "下の矢印" },
  { key: "Undo", label: "取り消す" },
];

/** エディタの補助のキーの行の props。 */
export type EditorKeyBarProps = {
  /** 横に送るキーを押したとき。 */
  onKey: (key: EditorKey) => void;
  /** 「キーボードを閉じる」を押したとき。 */
  onDismiss: () => void;
  /** 右端の「キーボードを閉じる」の左に置く操作。「保存」と「実行」を渡す。 */
  actions?: ReactNode | undefined;
  testIds?: { bar?: string; dismiss?: string } | undefined;
  /** `testIds` と同じ要素に付ける、画面仕様書の構成要素の目印。 */
  marks?: { bar?: ElementMark | undefined; dismiss?: ElementMark | undefined } | undefined;
};

// constraint: 押してもフォーカスをエディタの入力欄に残す。フォーカスが移ると、スマホのキーボードが閉じる
const preventDefault = (event: SyntheticEvent | PointerEvent) => event.preventDefault();

/**
 * コードのエディタの下に置く、記号と矢印のキーの行。いつ出すかは呼ぶ側が決める。
 * 収まらないキーは横に送って出し、右端の操作は固定する。行のどこを押しても、フォーカスは移らない。
 *
 * @param props - キーを押したときの操作と、右端に置く操作
 * @returns 補助のキーの行の `<div>` 要素
 * @example
 * ```tsx
 * <EditorKeyBar actions={<SaveButton />} onDismiss={blur} onKey={apply} />
 * ```
 */
export function EditorKeyBar({ onKey, onDismiss, actions, testIds, marks }: EditorKeyBarProps) {
  return (
    <div
      className={styles["bar"]}
      data-testid={testIds?.bar}
      data-toast-avoid="bottom"
      onMouseDown={preventDefault}
      onPointerDown={preventDefault}
      role="presentation"
      {...marks?.bar}
    >
      <fieldset className={styles["keys"]}>
        <legend className={styles["srOnly"]}>補助のキー</legend>
        {KEYS.map((item) => (
          <button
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
      <div className={styles["actions"]}>
        {actions}
        <button
          aria-label="キーボードを閉じる"
          className={styles["dismiss"]}
          data-focus-ring="inset"
          data-testid={testIds?.dismiss}
          onClick={onDismiss}
          type="button"
          {...marks?.dismiss}
        >
          <svg aria-hidden="true" height="24" viewBox="0 0 24 24" width="24">
            <path
              d="M3 5h18v9H3zM8 11h8M9 18l3 3 3-3"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
