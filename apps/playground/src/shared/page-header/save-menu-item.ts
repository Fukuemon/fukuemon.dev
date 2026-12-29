import type { ActionMenuItem } from "@fukuemon/ui";

/** 「…」メニューの「保存」の項目。 */
export const saveMenuItem = (onSelect: () => void): ActionMenuItem => ({
  id: "save",
  label: "保存",
  onSelect,
  mark: { "data-element": "メニューの「保存」", "data-kind": "操作" },
  testId: "playground-code-menu-save",
});
