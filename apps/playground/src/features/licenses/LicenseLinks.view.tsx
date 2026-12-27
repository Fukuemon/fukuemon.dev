import { Link } from "@fukuemon/ui";

import type { LicenseLink } from "./manifest.logic";
import styles from "./LicensesView.module.css";

/** ライセンスとソースへのリンクの一覧。新しいタブで開く。 */
export function LicenseLinks({ links }: { links: readonly LicenseLink[] }) {
  return (
    <ul aria-label="ライセンスとソース" className={styles["list"]}>
      {links.map(({ id, label, elementName, href }) => (
        <li key={id}>
          <Link
            data-element={elementName}
            data-kind="操作"
            data-testid={`playground-licenses-${id}`}
            href={href}
            isExternal
            isStandalone
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
