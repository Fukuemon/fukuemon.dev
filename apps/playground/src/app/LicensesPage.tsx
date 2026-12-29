import { LicensesView } from "../features/licenses/LicensesView.container";
import { SiteHeader } from "../shared/page-header/SiteHeader";
import styles from "./LicensesPage.module.css";

/** ライセンスのページ。search params の `material` で、教材を選ぶ。 */
export function LicensesPage({ search }: { search: string }) {
  return (
    <>
      <SiteHeader />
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
    </>
  );
}
