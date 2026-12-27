import type { RefObject } from "react";

/** 戻し先の候補。先に書いた要素を優先する。 */
const TARGETS = [
  '[data-notice-return="more"] button',
  '[data-notice-return="help"] button',
  '[data-notice-return="licenses"]',
  '[data-notice-return="tabs"] [role="tab"][aria-selected="true"]',
];

/**
 * 通知が 0 件になって件数のボタンが消えるときの、フォーカスの戻し先。
 * 起動し直しで要素が作り直されても使えるように、読むたびに DOM から今の要素を返す。
 */
export const noticeReturnFocusRef: RefObject<HTMLElement | null> = {
  get current() {
    for (const selector of TARGETS) {
      const element = document.querySelector<HTMLElement>(selector);
      if (element) return element;
    }
    return null;
  },
};
