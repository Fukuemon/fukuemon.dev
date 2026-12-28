import styles from "./titles.module.css";

/** 開けなかったときの画面の題。高さの低い画面では、読み上げだけに残す（apps/playground/adr/narrow-layout.md）。 */
export const title = (
  <h1 className={styles["title"]} data-element="ページ見出し" data-testid="playground-code-heading">
    コードの実行環境
  </h1>
);

/** ヘッダの帯の題。帯は教材の名前を見せるので、題を読み上げだけに残す。 */
export const srTitle = (
  <h1
    className={styles["srOnly"]}
    data-element="ページ見出し"
    data-testid="playground-code-heading"
  >
    コードの実行環境
  </h1>
);
