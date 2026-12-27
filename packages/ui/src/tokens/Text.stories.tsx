import type { Meta, StoryObj } from "@storybook/react-vite";

import styles from "./Text.stories.module.css";

const SAMPLE = "記事を読み、コードを動かす。Read the article.";

/** 文字のセマンティックトークンを、用途の名前と見本で並べる。 */
function TextTokens() {
  return (
    <div className={styles["root"]}>
      <section className={styles["item"]}>
        <code className={styles["name"]}>display-lg（明朝、トップの広い画面）</code>
        <p className={styles["displayLg"]}>Fukuemon</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>display-sm（明朝、トップの狭い画面）</code>
        <p className={styles["displaySm"]}>Fukuemon</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>section-lg（明朝、トップの広い画面）</code>
        <p className={styles["sectionLg"]}>経歴</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>section-sm（明朝、トップの狭い画面）</code>
        <p className={styles["sectionSm"]}>経歴</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>heading-lg（明朝）</code>
        <p className={styles["headingLg"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>heading-md（明朝）</code>
        <p className={styles["headingMd"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>heading-sm（明朝）</code>
        <p className={styles["headingSm"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>body-lg（トップの本文）</code>
        <p className={styles["bodyLg"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>body</code>
        <p className={styles["body"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>body-dense</code>
        <p className={styles["bodyDense"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>label</code>
        <p className={styles["label"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>caption</code>
        <p className={styles["caption"]}>{SAMPLE}</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>code（等幅）</code>
        <p className={styles["code"]}>const 値 = fetch("/api");</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>code-dense（等幅）</code>
        <p className={styles["codeDense"]}>content-type: application/json</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>compact（コードを動かす画面だけ）</code>
        <p className={styles["compact"]}>10:00:00.120 server.js</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>label-compact（コードを動かす画面だけ）</code>
        <p className={styles["labelCompact"]}>error 1</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>body-compact（コードを動かす画面だけ）</code>
        <p className={styles["bodyCompact"]}>server.js</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>code-compact（等幅、コードを動かす画面だけ）</code>
        <p className={styles["codeCompact"]}>const 値 = fetch("/api");</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>
          course-title（明朝の 700、プレイグラウンドだけ。狭い画面は 17px）
        </code>
        <p className={styles["courseTitle"]}>Node の HTTP サーバー</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>run（プレイグラウンドだけ。狭い画面は 15px）</code>
        <p className={styles["run"]}>実行</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>notice（プレイグラウンドだけ）</code>
        <p className={styles["notice"]}>保存しました。</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>compact-summary（コードを動かす画面の結果の見出し）</code>
        <p className={styles["compactSummary"]}>1 個の文を 8 ms で実行しました。</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>table-grid（結果の表の行）</code>
        <p className={styles["tableGrid"]}>user-100 438</p>
      </section>
      <section className={styles["item"]}>
        <code className={styles["name"]}>font-playground（プレイグラウンドの部品の書体）</code>
        <p className={styles["playground"]}>{SAMPLE}</p>
      </section>
    </div>
  );
}

const meta = {
  title: "トークン/文字",
  component: TextTokens,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TextTokens>;

export default meta;

export const Overview: StoryObj<typeof meta> = { name: "一覧" };
