import { useSyncExternalStore } from "react";
import { ThemeMenu as ThemeActionMenu } from "@fukuemon/ui";
import styles from "./SiteHeader.module.css";

const subscribeNothing = () => () => {};

/**
 * ヘッダーの、ライトとダークを選ぶボタンとメニュー。まだ選んでいないときは「自動」を今の値にする。
 * サーバーで描いた HTML では、場所を空けて隠す。押せるようになると、保存した値の名前で出る。
 */
export function ThemeMenu() {
  const isReady = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  return (
    <span className={styles["themeControl"]} data-ready={isReady}>
      <ThemeActionMenu testId="site-header-theme" />
    </span>
  );
}
