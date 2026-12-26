import styles from "./titles.module.css";

/** 高さの低い画面では、題を読み上げだけに残す（apps/playground/adr/narrow-layout.md）。 */
export const title = (
  <h1 className={styles["title"]} data-element="ページ見出し" data-testid="playground-code-heading">
    コードの実行環境
  </h1>
);

/** 狭い配置のヘッダの題。ヘッダは 1 段に収めるので、題を読み上げだけに残し、プロジェクトの名前を見せる。 */
export const srTitle = <h1 className={styles["srOnly"]}>コードの実行環境</h1>;

/** 広い配置のヘッダの帯の題。帯の高さ 40px（触る端末では 44px）に収まる大きさにする（apps/playground/DesignDoc.md）。 */
export const bandTitle = (
  <h1
    className={styles["bandTitle"]}
    data-element="ページ見出し"
    data-testid="playground-code-heading"
  >
    コードの実行環境
  </h1>
);
