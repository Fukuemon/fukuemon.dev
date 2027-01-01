import { type RefObject, useEffect, useRef, useState } from "react";

type Target = "tab" | "editor" | { pane: string };

/** ペインの主な操作の要素を選ぶセレクタ。`input` は、触る端末でキーボードが出る要素を指すことを示す。 */
const PANE_TARGETS: Record<string, { selector: string; input: boolean }> = {
  editor: { selector: ".cm-content", input: true },
  input: { selector: ".cm-content", input: true },
  sql: { selector: ".cm-content", input: true },
  terminal: { selector: "textarea", input: true },
  preview: { selector: "button:not(:disabled)", input: false },
  log: { selector: '[role="tab"][aria-selected="true"]', input: false },
  result: { selector: '[role="tab"][aria-selected="true"]', input: false },
};

// constraint: 実行のボタンのように、見えたままの要素にあるフォーカスは動かさない
function focusTabIfHidden(root: HTMLElement) {
  const active = document.activeElement;
  if (active !== null && active !== document.body && active.closest("[hidden]") === null) return;
  root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
}

function focusPaneTarget(root: HTMLElement, pane: string) {
  const panel = root.querySelector<HTMLElement>(`[data-pane="${pane}"]`);
  if (!panel) return;
  const found = PANE_TARGETS[pane];
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const candidates =
    found && !(found.input && touch) ? panel.querySelectorAll<HTMLElement>(found.selector) : [];
  // constraint: SQL の切り替えで隠れた入力欄は、focus() を呼んでもフォーカスを受けない
  const target = [...candidates].find((element) => element.checkVisibility());
  (target ?? panel).focus();
}

/** 移り先へフォーカスを移す。次のフレームに延ばしたときは、取りやめる関数を返す。 */
function moveFocus(root: HTMLElement | null, target: Target | undefined) {
  if (target === undefined || root === null) return undefined;
  if (target === "tab") {
    focusTabIfHidden(root);
    return undefined;
  }
  // constraint: 開いたファイルのエディタは、同じ描画の Effect で作り直すので、次のフレームで探す
  const frame = requestAnimationFrame(() => {
    if (target === "editor") root.querySelector<HTMLElement>(".cm-content")?.focus();
    else focusPaneTarget(root, target.pane);
  });
  return () => cancelAnimationFrame(frame);
}

/**
 * 狭い配置で、タブを替えたりドロワーを閉じたりした後のフォーカスの移り先を決める。
 * 返した `rootRef` を、タブの帯とドロワーを囲む要素に付ける。
 * 移すのは、描き直してドロワーを閉じた後の Effect で、エディタとペインへは次のフレームで移す。ドロワーの dialog は、閉じると開く前の要素へフォーカスを戻すので、その後に移す。
 */
export function usePaneFocus(givenRef?: RefObject<HTMLDivElement | null>) {
  const ownRef = useRef<HTMLDivElement>(null);
  const rootRef = givenRef ?? ownRef;
  // 同じ移り先を続けて頼んでも Effect を流すよう、頼むたびに新しいオブジェクトにする
  const [request, setRequest] = useState<{ target: Target }>();

  useEffect(() => moveFocus(rootRef.current, request?.target), [request, rootRef]);

  return {
    rootRef,
    /** 隠れたペインにあったフォーカスを、帯の選んだタブへ移す。 */
    focusSelectedTab: () => setRequest({ target: "tab" }),
    /** エディタ（CodeMirror）の入力の領域へフォーカスを移す。 */
    focusEditor: () => setRequest({ target: "editor" }),
    /** `data-pane` が pane の要素の中の、主な操作の要素へ移す。触る端末の入力欄には移さず、ペインに移す。 */
    focusPane: (pane: string) => setRequest({ target: { pane } }),
  };
}
