import { type ActionMenuItem, useThemeItems } from "@fukuemon/ui";
import { signSvg } from "@fukuemon/ui/sign";
import signSource from "@fukuemon/ui/sign.svg?raw";

import { useLayoutMode } from "../layout/useLayoutMode";
import { SITE_ORIGIN } from "../lib/site-origin";
import { useThemedUrl } from "../theme/useThemeChoice";
import { ListBackLink } from "./ListBackLink";
import styles from "./SiteRow.module.css";

const sign = signSvg(signSource, styles["sign"]);

/** 単独の画面の帯の左端。PC の配置では、ロゴと一覧へ戻る矢印を「サイト内ナビゲーション」にまとめ、ほかの配置では矢印だけを置く。 */
export function RowStart() {
  const isPc = useLayoutMode() === "wide";
  const top = useThemedUrl(`${SITE_ORIGIN}/`);
  return (
    // constraint: 配置が替わっても矢印のフォーカスを保つように、要素は替えず、役割と名前だけを替える
    <div
      aria-label={isPc ? "サイト内ナビゲーション" : undefined}
      className={styles[isPc ? "nav" : "passThrough"]}
      role={isPc ? "navigation" : undefined}
    >
      {isPc && (
        <a
          aria-label="Fukuemon"
          className={styles["logo"]}
          dangerouslySetInnerHTML={{ __html: sign }}
          data-element="サイトロゴ"
          data-focus-ring="inset"
          data-kind="操作"
          data-testid="playground-header-logo"
          href={top}
        />
      )}
      <ListBackLink />
    </div>
  );
}

// constraint: 画面の高さから、枠の上下の余白、帯の高さ（band.module.css の 3.375rem）、メニューの上の余白を引く
const MENU_MAX_BLOCK_SIZE =
  "calc(100dvh - 2 * var(--app-space-md) - 3.375rem - var(--app-space-xs))";

/**
 * PC の配置の単独の画面の「…」の高さの上限を返す。ペインの枠は画面を超える分を切るので、超える項目は「…」の中で送る。
 *
 * @param embedded - 記事の埋め込みの枠か
 * @returns 埋め込みとほかの配置では undefined
 */
export function useSiteMenuMaxBlockSize(embedded: boolean): string | undefined {
  const isPc = useLayoutMode() === "wide";
  return !embedded && isPc ? MENU_MAX_BLOCK_SIZE : undefined;
}

/**
 * PC の配置の単独の画面の「…」に足す、「記事」と明るさの項目を返す。
 *
 * @param embedded - 記事の埋め込みの枠か
 * @returns 埋め込みとほかの配置では空の配列
 */
export function useSiteMenuItems(embedded: boolean): ActionMenuItem[] {
  const isPc = useLayoutMode() === "wide";
  const articles = useThemedUrl(`${SITE_ORIGIN}/articles`);
  const themeItems = useThemeItems();
  if (embedded || !isPc) return [];
  return [
    {
      id: "articles",
      label: "記事",
      href: articles,
      group: { id: "site" },
      mark: { "data-element": "メニューの「記事」", "data-kind": "操作" },
      testId: "playground-code-menu-articles",
    },
    ...themeItems.map((item) => ({
      ...item,
      group: { id: "theme", heading: "明るさ" },
      mark: { "data-element": `メニューの「${item.label}」`, "data-kind": "操作" as const },
      testId: `playground-code-theme-${item.id}`,
    })),
  ];
}
