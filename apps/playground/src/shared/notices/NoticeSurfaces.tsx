import { EditorView } from "@codemirror/view";
import {
  NoticePanel,
  type PlacementRect,
  type ToastAvoidTarget,
  ToastViewport,
} from "@fukuemon/ui";

import { typingStore } from "../layout/typing";

const TOAST_TEST_IDS = {
  toast: "playground-code-toast",
  close: "playground-code-toast-close",
  action: "playground-code-toast-action",
  undo: "playground-code-undo",
};

const PANEL_TEST_IDS = {
  panel: "playground-code-notice-panel",
  close: "playground-code-notice-panel-close",
};

const TERMINAL_CURSOR_SELECTOR = ".xterm-helper-textarea";
const TERMINAL_SCREEN_SELECTOR = ".xterm-screen";

const terminalInputRowTarget: ToastAvoidTarget = {
  observe: [TERMINAL_CURSOR_SELECTOR, TERMINAL_SCREEN_SELECTOR],
  getRects: () => {
    const rects: PlacementRect[] = [];
    for (const cursor of document.querySelectorAll<HTMLElement>(TERMINAL_CURSOR_SELECTOR)) {
      if (
        typeof cursor.checkVisibility === "function" &&
        !cursor.checkVisibility({ visibilityProperty: true })
      ) {
        continue;
      }
      const cursorRect = cursor.getBoundingClientRect();
      if (cursorRect.width <= 0 || cursorRect.height <= 0) continue;
      const terminal = cursor.closest<HTMLElement>(".xterm");
      const screen = terminal?.querySelector<HTMLElement>(TERMINAL_SCREEN_SELECTOR) ?? terminal;
      const horizontal =
        screen !== null && screen !== undefined ? screen.getBoundingClientRect() : cursorRect;
      if (horizontal.width <= 0) continue;
      rects.push({
        left: horizontal.left,
        right: horizontal.right,
        top: cursorRect.top,
        bottom: cursorRect.bottom,
      });
    }
    return rects;
  },
};

/** 画面のキーボードで入力している間の、エディタの主のカーソルの行。左右はエディタの幅にする。 */
const typingLineTarget: ToastAvoidTarget = {
  observe: [".cm-content", ".cm-activeLine"],
  getRects: () => {
    if (!typingStore.getSnapshot().typing) return [];
    const editor = document.querySelector<HTMLElement>(".cm-editor.cm-focused");
    const view = editor && EditorView.findFromDOM(editor);
    if (!editor || !view) return [];
    const { left, right } = editor.getBoundingClientRect();
    const block = view.lineBlockAt(view.state.selection.main.head);
    const top = view.documentTop + block.top;
    return [{ left, right, top, bottom: top + block.height }];
  },
};

// constraint: Tabs は帯の要素を外に出さないので、下のパネルのタブの列は構造で指定する。右に操作があるタブは、列を帯の包みがもう 1 段囲む。子孫の指定は、パネルの中のタブの列まで当たる
const BOTTOM_TAB_LIST_SELECTOR =
  '[data-bottom-tabs] > div > [role="tablist"], [data-bottom-tabs] > div > div > [role="tablist"]';

const AVOID_BOTTOM = [terminalInputRowTarget, typingLineTarget, BOTTOM_TAB_LIST_SELECTOR];

/** ページに 1 組だけ置く、Toast の置き場と「お知らせ」の面。`ToastProvider` の中に置く。 */
export function NoticeSurfaces() {
  return (
    <>
      <ToastViewport avoidBottom={AVOID_BOTTOM} testIds={TOAST_TEST_IDS} />
      <NoticePanel testIds={PANEL_TEST_IDS} />
    </>
  );
}
