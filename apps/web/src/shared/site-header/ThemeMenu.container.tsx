import { useSyncExternalStore } from "react";
import { ActionMenu } from "@fukuemon/ui";
import {
  changeTheme,
  readThemeChoice,
  THEME_CHANGE,
  THEME_CHOICES,
  type ThemeChoice,
} from "@fukuemon/ui/color-theme";
import styles from "./SiteHeader.module.css";

const subscribe = (onChange: () => void) => {
  const root = document.documentElement;
  root.addEventListener(THEME_CHANGE, onChange);
  return () => root.removeEventListener(THEME_CHANGE, onChange);
};

const current = (): ThemeChoice => readThemeChoice(document.documentElement) ?? "auto";

const icon = (
  <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
    <circle cx="10" cy="10" fill="none" r="7.25" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
  </svg>
);

const subscribeNothing = () => () => {};

/**
 * ヘッダーの、ライトとダークを選ぶボタンとメニュー。まだ選んでいないときは「自動」を今の値にする。
 * サーバーで描いた HTML では、場所を空けて隠す。押せるようになると、保存した値の名前で出る。
 */
export function ThemeMenu() {
  const choice = useSyncExternalStore(subscribe, current, () => "auto" as const);
  const isReady = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  const name = THEME_CHOICES.find((c) => c.value === choice)?.label;
  return (
    <span className={styles["themeControl"]} data-ready={isReady}>
      <ActionMenu
        icon={icon}
        items={THEME_CHOICES.map(({ value, label }) => ({
          id: value,
          label,
          isChecked: value === choice,
          onSelect: () => changeTheme(document.documentElement, () => localStorage, value),
          testId: `site-header-theme-${value}`,
        }))}
        label={`明るさ: ${name}`}
        mark={{ "data-element": "明るさの切り替え", "data-kind": "操作" }}
        testId="site-header-theme"
      />
    </span>
  );
}
