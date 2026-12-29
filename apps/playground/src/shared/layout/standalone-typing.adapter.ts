import { keyboardHeight, LOW_HEIGHT } from "@fukuemon/ui/keyboard";

import type { WritableStore } from "../store/store";
import { NOT_TYPING, type Typing, typingStore } from "./typing";

/** 画面の高さから引く、キーボードが覆う高さの CSS の変数。CodeMain.module.css が読む。 */
const KEYBOARD_PROPERTY = "--playground-keyboard";
const WIDE_QUERY = "(min-width: 48rem)";
const INPUT_SELECTOR = 'input, textarea, [contenteditable="true"]';

/**
 * 記事に埋め込まない画面で、画面のキーボードで入力しているかを判定して、store と CSS の変数に書く。
 * 幅 48rem 以上で高さ 500px 以上の画面では、入力中にしない。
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
  const apply = (keyboard: number, next: Typing) => {
    if (keyboard > 0) root.style.setProperty(KEYBOARD_PROPERTY, `${keyboard}px`);
    else root.style.removeProperty(KEYBOARD_PROPERTY);
    const last = store.getSnapshot();
    if (last.typing !== next.typing || last.hideFileTabs !== next.hideFileTabs) store.set(next);
  };
  const update = () => {
    const low = window.innerHeight < LOW_HEIGHT;
    const applies = low || !window.matchMedia(WIDE_QUERY).matches;
    const keyboard =
      applies && document.activeElement?.matches(INPUT_SELECTOR)
        ? keyboardHeight(window.innerHeight, viewport.height, viewport.offsetTop, viewport.scale)
        : 0;
    apply(keyboard, keyboard > 0 ? { typing: true, hideFileTabs: low } : NOT_TYPING);
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  document.addEventListener("focusin", update);
  document.addEventListener("focusout", update);
  update();
  return () => {
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
    document.removeEventListener("focusin", update);
    document.removeEventListener("focusout", update);
    apply(0, NOT_TYPING);
  };
}
