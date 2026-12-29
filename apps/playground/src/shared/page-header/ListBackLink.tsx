import { SITE_ORIGIN } from "../lib/site-origin";
import { useThemedUrl } from "../theme/useThemeChoice";
import styles from "./ListBackLink.module.css";

/** 一覧へ戻る操作の行き先にする、記事のサイトのプレイグラウンドの一覧の URL。末尾のスラッシュは付けない。 */
export const PLAYGROUND_LIST_URL = `${SITE_ORIGIN}/playground`;

/** ページのヘッダの左端に置く、一覧へ戻る矢印のリンク。押せる大きさは 44×44px にする。 */
export function ListBackLink() {
  const href = useThemedUrl(PLAYGROUND_LIST_URL);
  return (
    <a
      aria-label="プレイグラウンドの一覧へ"
      className={styles["back"]}
      data-element="「プレイグラウンド」リンク"
      data-focus-ring="inset"
      data-kind="操作"
      data-testid="playground-code-header-list"
      href={href}
    >
      <svg aria-hidden="true" height="24" viewBox="0 0 24 24" width="24">
        <path
          d="M14.5 5.5 8 12l6.5 6.5"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    </a>
  );
}
