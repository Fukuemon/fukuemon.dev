/** 面の外を押したら閉じる。Esc と閉じるボタンはブラウザが閉じる。 */
export function closeOnOutsideClick(dialog: HTMLDialogElement): void {
  // constraint: 面の外の押下は dialog 自身への click として届く
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

/** 面を開く。閉じた後のフォーカスは `opener` に戻る。 */
export function openModalFrom(opener: HTMLElement, dialog: HTMLDialogElement): void {
  // constraint: Safari はマウスの押下でボタンにフォーカスを移さず、閉じた後の戻り先がなくなる。図を押して開くときは、ボタンが画面の外にあってもページを送らない
  opener.focus({ preventScroll: true });
  dialog.showModal();
}
