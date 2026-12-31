import { signSvg } from "@fukuemon/ui/sign";
import signSource from "@fukuemon/ui/sign.svg?raw";

import { SITE_ORIGIN } from "../lib/site-origin";
import { ThemeButton } from "../theme/ThemeButton";
import { useThemedUrl } from "../theme/useThemeChoice";
import styles from "./SiteHeader.module.css";

const sign = signSvg(signSource, styles["sign"]);

/** 記事のサイトと同じ並びの、ページの上のヘッダー。署名のロゴ、サイトの中の移動、明るさのボタンを置く。 */
export function SiteHeader() {
  const top = useThemedUrl(`${SITE_ORIGIN}/`);
  const articles = useThemedUrl(`${SITE_ORIGIN}/articles`);
  const playground = useThemedUrl(`${SITE_ORIGIN}/playground`);
  return (
    <header
      className={styles["header"]}
      data-element="サイトヘッダー"
      data-testid="playground-header"
      data-toast-avoid="top"
    >
      <div className={styles["inner"]}>
        <a
          aria-label="Fukuemon"
          className={styles["logo"]}
          dangerouslySetInnerHTML={{ __html: sign }}
          data-element="サイトロゴ"
          data-focus-ring="outer"
          data-kind="操作"
          data-testid="playground-header-logo"
          href={top}
        />
        <div className={styles["end"]}>
          <nav aria-label="サイト内ナビゲーション">
            <ul className={styles["nav"]}>
              <li>
                <a
                  className={styles["link"]}
                  data-element="ヘッダーナビ「記事」"
                  data-focus-ring="outer"
                  data-kind="操作"
                  data-testid="playground-header-nav-articles"
                  href={articles}
                >
                  記事
                </a>
              </li>
              <li>
                <a
                  aria-current="true"
                  className={styles["link"]}
                  data-element="ヘッダーナビ「プレイグラウンド」"
                  data-focus-ring="outer"
                  data-kind="操作"
                  data-testid="playground-header-nav-playground"
                  href={playground}
                >
                  プレイグラウンド
                </a>
              </li>
            </ul>
          </nav>
          <ThemeButton />
        </div>
      </div>
    </header>
  );
}
