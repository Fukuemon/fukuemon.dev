import { useEffect, useLayoutEffect } from "react";

import { focusEditorArea } from "../layout/focus-editor-area";
import { focusShownPane } from "../layout/focus-shown-pane";
import { useTyping } from "../layout/typing";
import { currentLayoutMode } from "../layout/useLayoutMode";
import { createStore } from "../store/store";
import { useStore } from "../store/useStore";
import { type KeyBarRunSlot, keyBarShownStore } from "./key-bar-store";

/** キーの列を囲む要素の `data-testid`。 */
export const KEY_BAR_TEST_ID = "playground-code-key-bar";

/** キーの列の「実行」の `data-testid`。 */
export const KEY_RUN_TEST_ID = "playground-code-key-run";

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

/** キーを書き込める入力欄は、画面の中にあって見えているものだけである。 */
export const isWritable = (input: HTMLElement) => input.isConnected && input.checkVisibility();

/** 見えている入力欄を、slot のもの、コードのものの順に探す。 */
function shownInput(slot: KeyBarRunSlot) {
  for (const wanted of [slot, "code"]) {
    const selector = INPUTS.find((input) => input.slot === wanted)?.selector;
    const found = selector ? document.querySelector<HTMLElement>(selector) : null;
    if (found && isWritable(found)) return found;
  }
  return undefined;
}

/** 書き込む先が見えなくなったので、キーの列を外す。widened は、広い配置に替わったために見えなくなったときに true にする。 */
function dropTarget(slot: KeyBarRunSlot, widened: boolean) {
  // constraint: ResizeObserver は切り替えの描画の後に呼ぶので、移り先は切り替わった後の入力欄と面になる
  const active = document.activeElement;
  // constraint: 外れた「実行」にあったフォーカスは body に移っている
  const inBar =
    active?.closest(`[data-testid="${KEY_BAR_TEST_ID}"]`) ??
    (active === document.body && focusStore.getSnapshot().at === "bar");
  const input = widened && inBar ? shownInput(slot) : undefined;
  if (input) input.focus();
  else if (widened && inBar) focusEditorArea();
  else if (document.activeElement?.closest(`[data-testid="${KEY_RUN_TEST_ID}"]`)) focusShownPane();
  // constraint: 列のボタンが外れても focusout が出ないので、ここで at を "bar" から戻す。残ると、入力欄に戻ったときにキーボードが無いのに列が出る
  focusStore.set({ at: "other" });
}

/** 入力欄で Esc の後に押した Tab を、キーの列の先頭のキーに移す。 */
function moveTabToBar(event: KeyboardEvent) {
  const { key, shiftKey, ctrlKey, altKey, metaKey, defaultPrevented, target } = event;
  if (key !== "Tab" || shiftKey || ctrlKey || altKey || metaKey) return;
  // constraint: エディタが字下げと補完の確定に使う Tab は、defaultPrevented になる
  if (defaultPrevented || target !== focusStore.getSnapshot().input?.element) return;
  const first = document.querySelector<HTMLElement>(`[data-testid="${KEY_BAR_TEST_ID}"] button`);
  if (!first) return;
  event.preventDefault();
  first.focus();
}

/**
 * ページのフォーカスの移動を focusStore に書き始め、止める関数を返す。
 * keepsWhileInactive が true のときは、画面が非アクティブになったための focusout では、直前の状態を保つ。
 */
function watchFocus(keepsWhileInactive: boolean) {
  const write = (element: Element | null) =>
    focusStore.set(focusOn(element, focusStore.getSnapshot()));
  const onFocusIn = () => write(document.activeElement);
  // constraint: focusout の時点の activeElement は body なので、移る先で決める。body とすると、キーの列へ Tab で移る間に列が外れる
  const onFocusOut = ({ relatedTarget }: FocusEvent) => {
    if (keepsWhileInactive && !relatedTarget && !document.hasFocus()) return;
    const { input, at } = focusStore.getSnapshot();
    // constraint: 配置の切り替えでは、列の「実行」が ResizeObserver より先に外れて focusout が出る。ここで "other" にすると監視が止まり、移し先を選べない
    if (!relatedTarget && at === "bar" && input && !isWritable(input.element)) return;
    write(relatedTarget instanceof Element ? relatedTarget : null);
  };
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  window.addEventListener("focus", onFocusIn);
  onFocusIn();
  return () => {
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    window.removeEventListener("focus", onFocusIn);
  };
}

/**
 * キーの列を出すかと、キーを書き込む先の入力欄を返す。
 * コードか SQL の入力欄にフォーカスがあって入力中の間と、そこから移ったフォーカスがキーの列にある間に出す。
 *
 * 書き込む先の入力欄が見えなくなると外す。広い配置に替わって外すときに列にフォーカスがあれば、替わった後の同じ入力欄に移す。
 * 同じ SQL の入力欄が隠れたときは、見えているコードの入力欄に移す。どちらの入力欄も見えないときは、エディタの領域の全体に移す。
 * 列を出している間は、入力欄で Esc の後に押した Tab を列の先頭のキーに移す。
 *
 * @param enabled - false の間は出さない
 * @param keepsWhileInactive - 画面が非アクティブな間も、直前の状態を保つ。記事の枠は、親の記事へ移ったのと見分けられないので false にする
 * @returns 出さないときは undefined
 */
export function useKeyBarTarget(enabled: boolean, keepsWhileInactive: boolean) {
  const { typing } = useTyping();
  useEffect(() => watchFocus(keepsWhileInactive), [keepsWhileInactive]);
  const focus = useStore(focusStore);
  const shown = enabled && (focus.at === "bar" || (typing && focus.at === "input"));
  useLayoutEffect(() => {
    keyBarShownStore.set(shown);
    return () => keyBarShownStore.set(false);
  }, [shown]);
  const element = focus.input?.element;
  const slot = focus.input?.slot;
  useEffect(() => {
    if (!shown || !element || !slot) return;
    // constraint: ペインの切り替えは、描き直しの時点の DOM が切り替える前のままなので、入力欄の大きさの変化で判定し直す。大きさが 0 でも、見えていれば外さない
    const wasWide = currentLayoutMode() === "wide";
    const observer = new ResizeObserver(() => {
      if (!isWritable(element)) dropTarget(slot, !wasWide && currentLayoutMode() === "wide");
    });
    observer.observe(element);
    document.addEventListener("keydown", moveTabToBar);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", moveTabToBar);
    };
  }, [shown, element, slot]);
  return shown ? focus.input : undefined;
}
