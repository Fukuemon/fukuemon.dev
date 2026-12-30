import { useSyncExternalStore } from "react";

import {
  changeTheme,
  readThemeChoice,
  THEME_CHANGE,
  THEME_CHOICES,
  type ThemeChoice,
} from "../../platform/color-theme";

const watch = (onChange: () => void) => {
  const root = document.documentElement;
  root.addEventListener(THEME_CHANGE, onChange);
  return () => root.removeEventListener(THEME_CHANGE, onChange);
};

const selected = (): ThemeChoice => readThemeChoice(document.documentElement) ?? "auto";

/** 明るさのメニューの 1 項目。`ActionMenu` の項目にそのまま広げて使う。 */
export type ThemeItem = {
  id: ThemeChoice;
  label: string;
  isChecked: boolean;
  onSelect: () => void;
};

/**
 * 明るさを選ぶ「自動」「ライト」「ダーク」の 3 項目を返す。まだ選んでいないときは「自動」に印を付ける。
 *
 * @returns 選ぶと明るさを替えて保存する 3 項目。値が替わると描き直す
 */
export function useThemeItems(): ThemeItem[] {
  const choice = useSyncExternalStore(watch, selected, () => "auto" as const);
  return THEME_CHOICES.map(({ value, label }) => ({
    id: value,
    label,
    isChecked: value === choice,
    onSelect: () => changeTheme(document.documentElement, () => localStorage, value),
  }));
}
