/** 下から出る面の開閉。面の中身は呼ぶ側が持つ。 */
import { watchGesture } from "./sheet-gesture.adapter";
import { closesOnRelease } from "./sheet.logic";

const WIDE_QUERY = "(min-width: 48rem)";
const STATE_KEY = "fdSheet";

/** 面の開閉に使う要素 */
export type SheetParts = {
  dialog: HTMLDialogElement;
  /** 面を開くボタン。閉じた後のフォーカスの戻り先 */
  opener: HTMLButtonElement;
  /** 指で引き下げられる、面の上端 */
  handle: HTMLElement;
  closeButton: HTMLButtonElement;
};

/**
 * 面をモーダルのダイアログとして開閉できるようにし、開くボタンを押せる状態にする。
 * 端末の「戻る」で閉じられるように、開くときに履歴の項目を足し、ほかの方法で閉じたときはその項目を戻す。
 * 読み込み直しや「進む」で、面を閉じたままその項目に来たときも戻す。
 *
 * @param parts - 面の開閉に使う要素
 * @example
 * setupSheet({ dialog, opener, handle, closeButton });
 */
export function setupSheet({ dialog, opener, handle, closeButton }: SheetParts): void {
  const wide = matchMedia(WIDE_QUERY);
  // constraint: history.back() は後から反映されるので、反映を待つ間は項目を足さず、戻さない
  let returning = false;
  const isMarked = () => {
    const state: unknown = history.state;
    return (
      typeof state === "object" &&
      state !== null &&
      STATE_KEY in state &&
      state[STATE_KEY] === dialog.id
    );
  };
  const mark = () => history.pushState({ ...history.state, [STATE_KEY]: dialog.id }, "");
  const discardEntry = () => {
    if (dialog.open || returning || !isMarked()) return;
    returning = true;
    history.back();
  };

  const abortDrag = watchGesture(handle, {
    accept: (axis) => axis === "y",
    move: (_, _dx, dy) => {
      dialog.dataset["dragging"] = "";
      dialog.style.translate = `0 ${Math.max(0, dy)}px`;
    },
    release: (_, { dy, velocityY }, cancelled) => {
      const closes = !cancelled && closesOnRelease(dy, dialog.offsetHeight, velocityY);
      settle();
      if (closes) dialog.close();
    },
  });
  const settle = () => {
    delete dialog.dataset["dragging"];
    dialog.style.translate = "";
  };

  opener.addEventListener("click", () => {
    if (dialog.open || wide.matches) return;
    dialog.showModal();
    if (!returning && !isMarked()) mark();
  });
  closeButton.addEventListener("click", () => dialog.close());

  // constraint: 面の中で押して外で離した操作は、面の外を押したことにしない
  let pressedOutside = false;
  dialog.addEventListener("pointerdown", (event) => {
    pressedOutside = event.target === dialog;
  });
  dialog.addEventListener("click", (event) => {
    if (pressedOutside && event.target === dialog) dialog.close();
  });

  // constraint: モーダルのダイアログでも、端の要素からの Tab はブラウザの画面へ出るので、面の中で回す
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const items = [...dialog.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    const edge = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  });

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    abortDrag();
    settle();
    // constraint: Safari は押したボタンにフォーカスを移さないので、ブラウザの戻し先に任せられない
    if (!wide.matches) opener.focus({ preventScroll: true });
    discardEntry();
  });
  addEventListener("popstate", () => {
    if (returning) {
      returning = false;
      if (dialog.open) mark();
      return;
    }
    if (!dialog.open) discardEntry();
    else if (!isMarked()) dialog.close();
  });
  wide.addEventListener("change", () => {
    if (wide.matches && dialog.open) dialog.close();
  });

  discardEntry();

  opener.dataset["ready"] = "true";
}
