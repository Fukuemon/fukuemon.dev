import { useEffect, useLayoutEffect } from "react";

import { useTyping } from "../layout/typing";
import { createStore } from "../store/store";
import { useStore } from "../store/useStore";
import { type KeyBarRunSlot, keyBarShownStore } from "./key-bar-store";

/** キーの列を囲む要素の `data-testid`。 */
export const KEY_BAR_TEST_ID = "playground-code-key-bar";

const INPUTS: { slot: KeyBarRunSlot; selector: string }[] = [
  { slot: "code", selector: '[data-testid="playground-code-editor"] .cm-content' },
  { slot: "sql", selector: '[data-testid="playground-code-sql-query"] .cm-content' },
];

/** キーを書き込む先の入力欄と、フォーカスがその入力欄かキーの列にあるか。 */
type Focus = Readonly<{
  input?: { element: HTMLElement; slot: KeyBarRunSlot } | undefined;
  at: "input" | "bar" | "other";
}>;

function focusOn(element: Element | null, last: Focus): Focus {
  const found = element && INPUTS.find(({ selector }) => element.matches(selector));
  if (found && element instanceof HTMLElement)
    return { input: { element, slot: found.slot }, at: "input" };
  const inBar = element?.closest(`[data-testid="${KEY_BAR_TEST_ID}"]`);
  return { input: last.input, at: inBar ? "bar" : "other" };
}

const focusStore = createStore<Focus>({ at: "other" });

/** ページのフォーカスの移動を focusStore に書き始め、止める関数を返す。 */
function watchFocus() {
  const write = (element: Element | null) =>
    focusStore.set(focusOn(element, focusStore.getSnapshot()));
  const onFocusIn = () => write(document.activeElement);
  // constraint: focusout の時点の activeElement は body なので、移る先で決める。body とすると、キーの列へ Tab で移る間に列が外れる
  const onFocusOut = ({ relatedTarget }: FocusEvent) =>
    write(relatedTarget instanceof Element ? relatedTarget : null);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  onFocusIn();
  return () => {
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
  };
}

/**
 * キーの列を出すかと、キーを書き込む先の入力欄を返す。
 * コードか SQL の入力欄にフォーカスがあって入力中の間と、そこから移ったフォーカスがキーの列にある間に出す。
 *
 * @param enabled - false の間は出さない
 * @returns 出さないときは undefined
 */
export function useKeyBarTarget(enabled: boolean) {
  const { typing } = useTyping();
  useEffect(watchFocus, []);
  const focus = useStore(focusStore);
  const shown = enabled && (focus.at === "bar" || (typing && focus.at === "input"));
  useLayoutEffect(() => {
    keyBarShownStore.set(shown);
    return () => keyBarShownStore.set(false);
  }, [shown]);
  return shown ? focus.input : undefined;
}
