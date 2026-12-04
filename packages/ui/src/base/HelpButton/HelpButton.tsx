import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { IconButton } from "../IconButton/IconButton";

export type HelpButtonProps = {
  /** ボタンの読み上げる名前。 */
  label?: string;
  /** 開いたときに出す説明。 */
  children: ReactNode;
  /** compact は押せる領域を 28×28px にし、触る端末では見た目を 32px、押せる領域を 44px にする。コードを動かす画面の帯に置くときに使う。 */
  density?: "default" | "compact";
  /** ボタンと説明の `data-testid`。 */
  testIds?: { button: string; panel: string };
};

/**
 * 「?」のボタンと、押すと下に開く説明。初めてのときだけ要る説明を、画面に常に出さずに置く（docs/screens/rules.md の「補足とヘルプ」）。
 * 開いているときに押すか、説明の外を押すか、フォーカスがボタンと説明の外へ出ると閉じる。
 * フォーカスがボタンか説明の中にあるときに Escape キーを押すと、閉じてフォーカスをボタンに戻す。
 * 説明は読み上げの順でボタンの直後に置き、ボタンの `aria-expanded` で開閉を伝える。
 */
export function HelpButton({
  label = "ヘルプ",
  children,
  density = "default",
  testIds,
}: HelpButtonProps) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  const openAtPress = useRef<boolean | undefined>(undefined);

  useEffect(() => {
    const root = rootRef.current;
    if (!isOpen || !root) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.contains(event.target as Node)) setOpen(false);
    };
    // constraint: Escape は、フォーカスがボタンか説明の中にあるときだけ扱う。エディタの「Esc の後の Tab」や、補完と検索を閉じる Esc を横取りしない
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    // constraint: フォーカスがボタンと説明の外へ出たら閉じる。説明が、移った先の要素（エディタの行）に重なり続けないようにする
    const onFocusOut = (event: FocusEvent) => {
      if (!root.contains(event.relatedTarget as Node | null)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-flex" ref={rootRef}>
      <IconButton
        aria-controls={isOpen ? panelId : undefined}
        aria-expanded={isOpen}
        data-testid={testIds?.button}
        density={density}
        icon={
          <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
            <circle cx="10" cy="10" fill="none" r="7.25" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M7.75 8a2.25 2.25 0 1 1 3.4 1.93c-.68.4-1.15.9-1.15 1.7V12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <circle cx="10" cy="14.5" fill="currentColor" r="1" />
          </svg>
        }
        label={label}
        // constraint: WebKit は押したボタンにフォーカスを移さない。説明にフォーカスがあるときにボタンを押すと、focusout で閉じた後の click で開き直すので、ポインターの click は押した時点の開閉で切り替える
        // constraint: click にならなかった押下（外で離す、右クリック）の控えが残るので、ポインターでない click（キーボード、detail が 0）は控えを使わない
        onClick={(event) => {
          setOpen(!(event.detail > 0 ? (openAtPress.current ?? isOpen) : isOpen));
          openAtPress.current = undefined;
        }}
        onPointerDown={() => {
          openAtPress.current = isOpen;
        }}
        ref={buttonRef}
      />
      {isOpen && (
        <div
          className={
            density === "compact"
              ? "absolute top-full right-0 z-20 mt-1 w-72 animate-fade-in rounded-control border border-border-field bg-surface-raised px-3 py-2 text-body-compact text-text shadow-raised focus-visible:focus-ring-inset"
              : "absolute top-full right-0 z-20 mt-1 w-80 animate-fade-in rounded-control border border-border-field bg-surface-raised p-4 text-body text-text shadow-raised focus-visible:focus-ring"
          }
          data-testid={testIds?.panel}
          id={panelId}
          // constraint: 説明の文字を押したときに、フォーカスを説明へ移す。移らないと、フォーカスが body へ移り、focusout で説明が閉じ、Escape キーも届かない
          tabIndex={-1}
        >
          {children}
        </div>
      )}
    </div>
  );
}
