import type { ActionMenuItem } from "@fukuemon/ui";

/** 「…」メニューの「キーの一覧」の項目。 */
export const shortcutsMenuItem = (onSelect: () => void): ActionMenuItem => ({
  id: "shortcuts",
  label: "キーの一覧",
  onSelect,
  mark: { "data-element": "メニューの「キーの一覧」", "data-kind": "操作" },
  testId: "playground-code-menu-shortcuts",
});
