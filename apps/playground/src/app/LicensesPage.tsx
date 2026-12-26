import { LicensesView } from "../features/licenses/LicensesView.container";
import styles from "./LicensesPage.module.css";

/** ライセンスのページ。search params の `material` で、教材を選ぶ。 */
export function LicensesPage({ search }: { search: string }) {
  return (
    <main className={styles["root"]}>
      <h1
        className={styles["title"]}
        data-element="ページ見出し"
        data-testid="playground-licenses-heading"
      >
        ライセンス
      </h1>
      <LicensesView material={new URLSearchParams(search).get("material")} />
    </main>
  );
}
