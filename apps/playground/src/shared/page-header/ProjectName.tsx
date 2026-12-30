import { useEffect, useId, useRef, useState } from "react";

import styles from "./ProjectName.module.css";

/**
 * ヘッダのプロジェクトの名前。押すと、名前の下に全文を出す。
 * もう一度押すか、外を押すか、フォーカスが外へ出るか、Escape キーを押すと閉じる。Escape キーでは、フォーカスを名前へ戻す。
 */
export function ProjectName({ name }: { name: string }) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const [isOpen, setOpen] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!isOpen || !root) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node && root.contains(event.target))) setOpen(false);
    };
    // constraint: Escape は、フォーカスが名前か全文の中にあるときだけ扱う。エディタの補完と検索を閉じる Esc を横取りしない
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node && root.contains(next))) setOpen(false);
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
    <span className={styles["root"]} ref={rootRef}>
      <button
        aria-controls={isOpen ? panelId : undefined}
        aria-expanded={isOpen}
        className={styles["name"]}
        data-element="記事のプロジェクトの名前"
        data-focus-ring="inset"
        data-kind="操作"
        data-testid="playground-code-project-name"
        // constraint: Safari はクリックしたボタンにフォーカスを移さないので、移しておく。移さないと Escape キーが届かない
        onClick={(event) => {
          event.currentTarget.focus();
          setOpen(!isOpen);
        }}
        ref={buttonRef}
        type="button"
      >
        <span className={styles["text"]}>{name}</span>
      </button>
      {isOpen && (
        <span
          className={styles["full"]}
          data-element="プロジェクトの名前の全文"
          data-focus-ring="inset"
          data-testid="playground-code-project-name-full"
          id={panelId}
          // constraint: 全文を押したときにフォーカスを全文へ移す。移らないと、focusout で全文が閉じる
          tabIndex={-1}
        >
          {name}
        </span>
      )}
    </span>
  );
}
