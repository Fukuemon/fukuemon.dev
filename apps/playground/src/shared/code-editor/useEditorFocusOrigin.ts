import { type FocusEvent, type PointerEvent, useEffect, useRef, useState } from "react";

type Input = "pointer" | "key";

// constraint: 入力が無いうちのフォーカス（開いた直後に移すもの）には輪を引かない。輪は、キーを押してエディタに入ったときだけ引く
let lastInput: Input = "pointer";
let subscribers = 0;

const onPointerDown = () => {
  lastInput = "pointer";
};
const onKeyDown = () => {
  lastInput = "key";
};

/**
 * エディタ（CodeMirror）にフォーカスが入ったのが、キーの操作か、ポインターの操作かを控える。
 * 返した props を、エディタを囲む要素に付ける。`data-editor-focus` は、キーで入ったときに `keyboard`、それ以外で `pointer` になる。
 * 輪は `data-editor-focus="keyboard"` と `.cm-focused` を持つ子孫の条件で、`data-focus-ring` を付けた要素に引く（playground.css）。押して入ったときは、カーソルと今の行の面だけでフォーカスを示す（docs/screens/playground/playground-code.md）。
 * キーで入った後でも、エディタの中を押すと `pointer` にする。ほかのタブやウィンドウから戻ったときは、入ったときの値を保つ。
 * CodeMirror の入力欄は contenteditable で、押して入っても :focus-visible が真になるので、CSS だけでは分けられない。
 */
export function useEditorFocusOrigin() {
  const [origin, setOrigin] = useState<Input>("pointer");
  const leftWindow = useRef(false);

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

  // constraint: ウィンドウを離れている間か戻ったときに、フォーカスがエディタの外へ移ったら、戻ったときの印を消す。印が残ると、次にキーで入っても輪を引かない
  useEffect(() => {
    const onFocusIn = (event: globalThis.FocusEvent) => {
      if (event.target instanceof Element && event.target.closest(".cm-editor") === null) {
        leftWindow.current = false;
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    return () => document.removeEventListener("focusin", onFocusIn, true);
  }, []);

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    if (!(event.target instanceof Element)) return;
    const editor = event.target.closest(".cm-editor");
    if (editor === null) return;
    // constraint: ほかのタブやウィンドウから戻ると、ブラウザは relatedTarget の無い focus を出し直す。その時点の最後の入力（打った文字）で決め直さない
    const isReturn = leftWindow.current && event.relatedTarget === null;
    leftWindow.current = false;
    if (isReturn) return;
    // constraint: エディタの中でフォーカスが動いたとき（検索の欄から行へ戻る）は、入ったときの控えを残す
    if (event.relatedTarget instanceof Node && editor.contains(event.relatedTarget)) return;
    setOrigin(lastInput);
  };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!(event.target instanceof Element) || event.target.closest(".cm-editor") === null) return;
    leftWindow.current = event.relatedTarget === null && !document.hasFocus();
  };

  const onPointerDownInside = (event: PointerEvent<HTMLElement>) => {
    if (event.target instanceof Element && event.target.closest(".cm-editor") !== null) {
      setOrigin("pointer");
    }
  };

  return {
    "data-editor-focus": origin === "key" ? "keyboard" : "pointer",
    onBlur,
    onFocus,
    onPointerDown: onPointerDownInside,
  } as const;
}
