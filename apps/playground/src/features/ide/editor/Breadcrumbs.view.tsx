import styles from "./Breadcrumbs.module.css";

/**
 * エディタの上に、開いているファイルのプロジェクトのルートからのパスを「›」でつないで出す。
 * 幅が足りないときは、ファイルの名前を残し、手前のディレクトリの名前を「…」で切る。
 */
export function Breadcrumbs({ path }: { path: string }) {
  const segments = path.split("/");
  const last = segments.length - 1;
  return (
    <ol
      aria-label="ファイルのパス"
      className={styles["list"]}
      data-element="パンくず"
      data-testid="playground-code-breadcrumbs"
    >
      {segments.map((segment, index) => (
        <li
          className={index === last ? `${styles["item"]} ${styles["itemLast"]}` : styles["item"]}
          key={segments.slice(0, index + 1).join("/")}
        >
          {index > 0 && <span aria-hidden="true">›</span>}
          <span className={index === last ? styles["last"] : styles["directory"]}>{segment}</span>
        </li>
      ))}
    </ol>
  );
}
