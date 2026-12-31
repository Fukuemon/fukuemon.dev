import { type ThemeMenuProps, ThemeMenu } from "@fukuemon/ui";

import styles from "./ThemeButton.module.css";

/** ライトとダークを選ぶボタンとメニュー。まだ選んでいないときは「自動」を今の値にする。帯に置くときは `density` を `compact` にすると、項目を詰め、ボタンを 44×44px にする。 */
export function ThemeButton({ density }: { density?: ThemeMenuProps["density"] }) {
  const menu = <ThemeMenu {...(density && { density })} testId="playground-code-theme" />;
  return density === "compact" ? <span className={styles["band"]}>{menu}</span> : menu;
}
