import { ActionMenu, type ActionMenuProps } from "@fukuemon/ui";
import { changeTheme, THEME_CHOICES } from "@fukuemon/ui/color-theme";

import styles from "./ThemeButton.module.css";
import { useThemeChoice } from "./useThemeChoice";

const icon = (
  <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
    <circle cx="10" cy="10" fill="none" r="7.25" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
  </svg>
);

/** ライトとダークを選ぶボタンとメニュー。まだ選んでいないときは「自動」を今の値にする。帯に置くときは `density` を `compact` にすると、項目を詰め、ボタンを 44×44px にする。 */
export function ThemeButton({ density }: { density?: ActionMenuProps["density"] }) {
  const choice = useThemeChoice() ?? "auto";
  const name = THEME_CHOICES.find((item) => item.value === choice)?.label;
  const menu = (
    <ActionMenu
      {...(density && { density })}
      icon={icon}
      items={THEME_CHOICES.map(({ value, label }) => ({
        id: value,
        label,
        isChecked: value === choice,
        onSelect: () => changeTheme(document.documentElement, () => localStorage, value),
        testId: `playground-code-theme-${value}`,
      }))}
      label={`明るさ: ${name}`}
      mark={{ "data-element": "明るさの切り替え", "data-kind": "操作" }}
      testId="playground-code-theme"
    />
  );
  return density === "compact" ? <span className={styles["band"]}>{menu}</span> : menu;
}
