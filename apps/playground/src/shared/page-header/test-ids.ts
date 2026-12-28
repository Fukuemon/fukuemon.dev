import type { ElementMark } from "@fukuemon/ui";

/** 「初期の状態に戻す」の確認の testid。コードを動かす画面と、SQL のパネルだけの画面で同じにする。 */
export const RESET_DIALOG_TEST_IDS = {
  dialog: "playground-code-reset-dialog",
  confirm: "playground-code-reset-dialog-submit",
  cancel: "playground-code-reset-dialog-cancel",
  title: "playground-code-reset-dialog-title",
  body: "playground-code-reset-dialog-body",
};

/** 「初期の状態に戻す」の確認の構成要素の目印。コードを動かす画面と、SQL のパネルだけの画面で同じにする。 */
export const RESET_DIALOG_MARKS = {
  dialog: { "data-element": "ダイアログ本体" },
  confirm: { "data-element": "「初期の状態に戻す」ボタン", "data-kind": "操作" },
  cancel: { "data-element": "「やめる」ボタン", "data-kind": "操作" },
  title: { "data-element": "ダイアログ見出し" },
  body: { "data-element": "確認の説明と注意" },
} as const satisfies Record<string, ElementMark>;

/** サンプルのメニューが出す、切り替えの確認のダイアログに付ける testid。 */
export const SAMPLE_SWITCH_DIALOG_TEST_IDS = {
  dialog: "playground-code-sample-switch-dialog",
  confirm: "playground-code-sample-switch-dialog-submit",
  cancel: "playground-code-sample-switch-dialog-cancel",
  title: "playground-code-sample-switch-dialog-title",
  body: "playground-code-sample-switch-dialog-body",
};

/** サンプルのメニューが出す、切り替えの確認のダイアログに付ける構成要素の目印。 */
export const SAMPLE_SWITCH_DIALOG_MARKS = {
  dialog: { "data-element": "ダイアログ本体" },
  confirm: { "data-element": "「切り替える」ボタン", "data-kind": "操作" },
  cancel: { "data-element": "「やめる」ボタン", "data-kind": "操作" },
  title: { "data-element": "ダイアログ見出し" },
  body: { "data-element": "確認の説明" },
} as const satisfies Record<string, ElementMark>;
