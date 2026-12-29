import {
  isPinchZoomed,
  KEYBOARD_SETTLE_MS,
  type KeyboardInsets,
  keyboardInsets,
  LOW_HEIGHT,
  placedInsets,
} from "@fukuemon/ui/keyboard";

import type { WritableStore } from "../store/store";
import { NOT_TYPING, type Typing, typingStore } from "./typing";

/** 画面の高さから引く、キーボードが覆う高さの CSS の変数。CodeMain.module.css が読む。 */
const KEYBOARD_PROPERTY = "--playground-keyboard";
/** 画面の上端を置く位置の CSS の変数。CodeMain.module.css が読む。 */
const TOP_PROPERTY = "--playground-viewport-top";
const WIDE_QUERY = "(min-width: 48rem)";
const INPUT_SELECTOR = 'input, textarea, [contenteditable="true"]';

/**
 * 記事に埋め込まない画面で、画面のキーボードで入力しているかを判定して、store と CSS の変数に書く。
 * 幅 48rem 以上で高さ 500px 以上の画面では、入力中にしない。
 * 入力中になった後は、フォーカスがボタンなどに移っただけでは終えず、キーボードが閉じたときに終える。
 *
 * @param store - 書き込む先
 * @returns 監視を止め、書いた値を戻す関数。`visualViewport` が無いブラウザでは何もしない
 * @example
 * watchStandaloneTyping();
 */
export function watchStandaloneTyping(store: WritableStore<Typing> = typingStore): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => undefined;
  const root = document.documentElement;
  let insets: KeyboardInsets | undefined;
  let settleTimer: number | undefined;
  let measuredHeight = 0;
  const setProperty = (name: string, value: number | undefined) => {
    if (value) root.style.setProperty(name, `${value}px`);
    else root.style.removeProperty(name);
  };
  const apply = (next: KeyboardInsets | undefined, typing: Typing) => {
    const held = next === insets && window.innerHeight !== measuredHeight;
    if (next !== insets) measuredHeight = window.innerHeight;
    insets = next;
    const placed = next && held ? placedInsets(next, window.innerHeight) : next;
    setProperty(KEYBOARD_PROPERTY, placed?.covered);
    setProperty(TOP_PROPERTY, placed?.top);
    const last = store.getSnapshot();
    if (last.typing !== typing.typing || last.hideFileTabs !== typing.hideFileTabs) {
      store.set(typing);
    }
  };
  const judge = (mayClose: boolean) => {
    const low = window.innerHeight < LOW_HEIGHT;
    const applies = low || !window.matchMedia(WIDE_QUERY).matches;
    const writing = insets !== undefined || !!document.activeElement?.matches(INPUT_SELECTOR);
    const next =
      applies && writing
        ? keyboardInsets(
            {
              layoutHeight: window.innerHeight,
              layoutWidth: document.documentElement.clientWidth,
              height: viewport.height,
              offsetTop: viewport.offsetTop,
              scale: viewport.scale,
            },
            insets,
            mayClose,
          )
        : undefined;
    apply(next, next ? { typing: true, hideFileTabs: low } : NOT_TYPING);
  };
  const update = () => {
    window.clearTimeout(settleTimer);
    judge(false);
    if (insets && isPinchZoomed(viewport.scale)) {
      settleTimer = window.setTimeout(() => judge(true), KEYBOARD_SETTLE_MS);
    }
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  // constraint: 端末を回すと、innerHeight が visualViewport の知らせより後に変わることがある
  window.addEventListener("resize", update);
  document.addEventListener("focusin", update);
  document.addEventListener("focusout", update);
  update();
  return () => {
    window.clearTimeout(settleTimer);
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    document.removeEventListener("focusin", update);
    document.removeEventListener("focusout", update);
    apply(undefined, NOT_TYPING);
  };
}
