import { THEME_CHANGE } from "../src/platform/color-theme";

/**
 * story に入る前の明るさを覚え、story を離れるときに戻して通知する。`ThemeMenu` を置く story の `beforeEach` に渡す。
 *
 * @returns `html` の `data-theme-setting` と `data-theme`、保存した値を戻す後片付け
 */
export function restoreTheme(): () => void {
  const root = document.documentElement;
  const setting = root.dataset["themeSetting"];
  const theme = root.dataset["theme"];
  const saved = localStorage.getItem("fd-theme");
  return () => {
    if (setting === undefined) delete root.dataset["themeSetting"];
    else root.dataset["themeSetting"] = setting;
    if (theme === undefined) delete root.dataset["theme"];
    else root.dataset["theme"] = theme;
    if (saved === null) localStorage.removeItem("fd-theme");
    else localStorage.setItem("fd-theme", saved);
    root.dispatchEvent(new CustomEvent(THEME_CHANGE));
  };
}
