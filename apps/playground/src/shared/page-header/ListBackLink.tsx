import { type ActionMenuItem, Link } from "@fukuemon/ui";

import { SITE_ORIGIN } from "../lib/site-origin";
import styles from "./ListBackLink.module.css";

/** 一覧へ戻る操作の行き先にする、記事のサイトのプレイグラウンドの一覧の URL。末尾のスラッシュは付けない。 */
export const PLAYGROUND_LIST_URL = `${SITE_ORIGIN}/playground`;

/** 広い配置のページのヘッダで、題の左に置く、一覧へ戻るリンク。題と合わせて「プレイグラウンド / コードの実行環境」と読める形にする。 */
export function ListBackLink() {
  return (
    <span className={styles["root"]}>
      {/* Link の下の 4px の padding は hover の罫の場所なので外さず、包む span で打ち消して文字を帯の中央にそろえる（apps/playground/adr/flush-panes.md） */}
      <span className={styles["link"]}>
        <Link
          data-element="「プレイグラウンド」リンク"
          data-kind="操作"
          data-testid="playground-code-header-list"
          href={PLAYGROUND_LIST_URL}
          isStandalone
        >
          プレイグラウンド
        </Link>
      </span>
      <span aria-hidden="true">/</span>
    </span>
  );
}

/** 狭い配置の「…」のメニューの、一覧を開く項目。ヘッダを 1 段に保つため、リンクをヘッダに置かずにメニューに入れる（apps/playground/adr/narrow-layout.md）。 */
export const listMenuItem: ActionMenuItem = {
  id: "list",
  label: "プレイグラウンドの一覧",
  onSelect: () => window.location.assign(PLAYGROUND_LIST_URL),
  testId: "playground-code-menu-list",
};
