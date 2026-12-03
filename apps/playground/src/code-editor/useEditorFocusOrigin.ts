import { type FocusEvent, useEffect, useState } from "react";

type Input = "pointer" | "key";

// constraint: 入力が無いうちのフォーカス（開いた直後に移すもの）は、ブラウザの :focus-visible と同じく輪を出す側に倒す
let lastInput: Input = "key";
let subscribers = 0;

const onPointerDown = () => {
  lastInput = "pointer";
};
const onKeyDown = () => {
  lastInput = "key";
};

/**
 * エディタ（CodeMirror）にフォーカスが入ったのが、キーの操作か、ポインターの操作かを控える。
 * 返した props を、エディタを囲む要素に付ける。`data-editor-focus` は、キーで入ったときに `keyboard`、押して入ったときに `pointer` になる。
 * 輪は `data-[editor-focus=keyboard]:has-[.cm-focused]:` の条件で引く。押して入ったときは、カーソルと今の行の面だけでフォーカスを示す（docs/adr/0091-flush-panes-in-playground.md）。
 * CodeMirror の入力欄は contenteditable で、押して入っても :focus-visible が真になるので、CSS だけでは分けられない。
 */
export function useEditorFocusOrigin() {
  const [origin, setOrigin] = useState<Input>("key");

  useEffect(() => {
    if (subscribers === 0) {
      document.addEventListener("pointerdown", onPointerDown, true);
      document.addEventListener("keydown", onKeyDown, true);
    }
    subscribers += 1;
    return () => {
      subscribers -= 1;
      if (subscribers > 0) return;
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    const editor = (event.target as Element).closest(".cm-editor");
    if (editor === null) return;
    // constraint: エディタの中でフォーカスが動いたとき（検索の欄から行へ戻る）は、入ったときの控えを残す
    if (event.relatedTarget instanceof Node && editor.contains(event.relatedTarget)) return;
    setOrigin(lastInput);
  };

  return { "data-editor-focus": origin === "key" ? "keyboard" : "pointer", onFocus } as const;
}
