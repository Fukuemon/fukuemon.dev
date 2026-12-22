import { Link } from "@fukuemon/ui";

import styles from "./LicenseLinks.module.css";

/** 配るイメージのライセンスとソースの場所。images は、イメージごとの NOTICE.md と sbom.json である。 */
export type Licenses = {
  images: readonly { name: string; noticeUrl: string; sbomUrl: string }[];
  unkernelSourceUrl: string;
  alpineSourceUrl: string;
};

/** ライセンスとソースへのリンク。licenses を省くと、何も出さない。 */
export function LicenseLinks({ licenses }: { licenses?: Licenses | undefined }) {
  if (!licenses) return null;
  const links = [
    ...licenses.images.flatMap(({ name, noticeUrl, sbomUrl }) => [
      { label: `${name} の NOTICE.md`, href: noticeUrl },
      { label: `${name} の sbom.json`, href: sbomUrl },
    ]),
    { label: "unkernel のソース", href: licenses.unkernelSourceUrl },
    { label: "Alpine のソース", href: licenses.alpineSourceUrl },
  ];
  return (
    <ul aria-label="ライセンスとソース" className={styles["root"]}>
      {links.map(({ label, href }) => (
        <li key={label}>
          <Link href={href} isExternal isStandalone>
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
