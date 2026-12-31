import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { ActionMenu } from "../base/ActionMenu/ActionMenu";
import { SeriesPager } from "../case/SeriesPager/SeriesPager";
import { THEME_CHOICES, type ThemeChoice } from "../platform/color-theme";
import { signSvg } from "../sign/sign";
import signSource from "../sign/sign.svg?raw";
import styles from "./Article.stories.module.css";

const meta = {
  title: "画面/記事",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const SIGN = signSvg(signSource, styles["sign"]);

const NAV = [
  { label: "記事", href: "#articles" },
  { label: "プレイグラウンド", href: "#playground" },
];

const themeIcon = (
  <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
    <circle cx="10" cy="10" fill="none" r="7.25" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
  </svg>
);

function ThemeMenu() {
  const [choice, setChoice] = useState<ThemeChoice>("auto");
  const name = THEME_CHOICES.find((c) => c.value === choice)?.label;
  return (
    <ActionMenu
      icon={themeIcon}
      items={THEME_CHOICES.map(({ value, label }) => ({
        id: value,
        label,
        isChecked: value === choice,
        onSelect: () => setChoice(value),
      }))}
      label={`明るさ: ${name}`}
    />
  );
}

/** サイトのヘッダーを写す。「記事」は、一覧では今のページ、記事ではその下のページとして示す。 */
function SiteHeader({ current }: { current: "page" | "true" }) {
  return (
    <header className={styles["header"]}>
      <div className={styles["headerInner"]}>
        <a
          aria-label="Fukuemon"
          className={styles["logo"]}
          dangerouslySetInnerHTML={{ __html: SIGN }}
          data-focus-ring="double"
          href="#top"
        />
        <div className={styles["headerEnd"]}>
          <nav
            aria-label="サイト内ナビゲーション"
            className={current === "page" ? styles["bottomBarNav"] : undefined}
          >
            <ul className={styles["nav"]}>
              {NAV.map(({ label, href }) => (
                <li key={href}>
                  <a
                    aria-current={href === "#articles" ? current : undefined}
                    className={styles["navLink"]}
                    data-focus-ring="outer"
                    href={href}
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <ThemeMenu />
        </div>
      </div>
    </header>
  );
}

const ARTICLES = [
  { title: "認可コードフローを手で追う", date: "2026-11-01", sub: "シリーズ OAuth を手で追う" },
  { title: "PKCE の値を作る", date: "2026-10-20", sub: "シリーズ OAuth を手で追う" },
  { title: "Cookie の属性を確かめる", date: "2026-10-02", sub: "HTTP、Cookie" },
];

export const List: Story = {
  name: "記事の一覧",
  parameters: { screens: { screenId: "article-list", stateId: "initial" } },
  render: () => (
    <div className={styles["page"]}>
      <SiteHeader current="page" />
      <main className={styles["main"]}>
        <div className={styles["listColumn"]}>
          <h1 className={styles["title"]} data-testid="article-list-heading">
            記事
          </h1>
          <ul className={styles["articles"]} data-testid="article-list-results">
            {ARTICLES.map((article) => (
              <li className={styles["articleRow"]} key={article.title}>
                <a className={styles["articleLink"]} href="#article" data-focus-ring="outer">
                  <span className={styles["articleHead"]}>
                    <span className={styles["articleTitle"]}>{article.title}</span>
                    <time className={styles["date"]} dateTime={article.date}>
                      {article.date}
                    </time>
                  </span>
                  <span className={styles["subline"]}>{article.sub}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  ),
};

const CODE = `const query = {
  response_type: "code",
  client_id: "demo",
  state,
};`;

export const Article: Story = {
  name: "記事",
  parameters: { screens: { screenId: "article-detail", stateId: "initial" } },
  render: () => (
    <div className={styles["page"]}>
      <SiteHeader current="true" />
      <main className={styles["articleMain"]}>
        <article className={styles["article"]}>
          <header className={styles["articleHeader"]}>
            <h1 className={styles["title"]} data-testid="article-detail-title">
              認可コードフローを手で追う
            </h1>
            <p className={styles["date"]} data-testid="article-detail-dates">
              <time dateTime="2026-11-01">2026-11-01</time>（更新{" "}
              <time dateTime="2026-11-15">2026-11-15</time>）
            </p>
          </header>
          <div className={styles["body"]} data-testid="article-detail-body">
            <p>
              ダミーの本文。クライアントは、利用者をサーバーの認可のページへ送り、戻ってきた認可コードをトークンと引き換える。
            </p>
            <h2 className={styles["heading2"]}>認可のリクエストを送る</h2>
            <p>ダミーの本文。認可のリクエストには、次の引数を付ける。</p>
            <table className={styles["table"]}>
              <thead>
                <tr>
                  <th scope="col">名前</th>
                  <th scope="col">意味</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>response_type</td>
                  <td>code を渡す</td>
                </tr>
                <tr>
                  <td>state</td>
                  <td>戻ってきたときに照らす値</td>
                </tr>
              </tbody>
            </table>
            <pre className={styles["code"]}>
              <code>{CODE}</code>
            </pre>
            <h3 className={styles["heading3"]}>state を確かめる</h3>
            <p>
              ダミーの本文。戻ってきた state
              が送った値と同じでなければ、認可コードを使わずに終える。
            </p>
          </div>
          <SeriesPager
            next={{ title: "PKCE の値を作る", href: "#next" }}
            position={2}
            prev={{ title: "OAuth の登場人物", href: "#prev" }}
            series="OAuth を手で追う"
            seriesHref="#series"
            testIds={{
              root: "article-detail-series",
              progress: "article-detail-series-progress",
              seriesLink: "article-detail-series-link",
              prev: "article-detail-series-prev",
              next: "article-detail-series-next",
            }}
            total={5}
          />
        </article>
      </main>
    </div>
  ),
};
