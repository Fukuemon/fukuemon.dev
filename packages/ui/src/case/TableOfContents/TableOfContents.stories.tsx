import type { Meta, StoryObj } from "@storybook/react-vite";
import { clsx } from "clsx";

import { type TableOfContentsItem, TableOfContents } from "./TableOfContents";
import styles from "./TableOfContents.stories.module.css";

const ITEMS: TableOfContentsItem[] = [
  { id: "overview", label: "認可コードフローの流れ", level: 2 },
  { id: "authorize", label: "認可のリクエストを送る", level: 2 },
  { id: "state", label: "state を確かめる", level: 3 },
  { id: "pkce", label: "PKCE の値を付ける", level: 3 },
  { id: "token", label: "トークンと引き換える", level: 2 },
  { id: "summary", label: "まとめ", level: 2 },
];

/**
 * 目次と、目次が指す見出しを並べた記事の例。見出しの間を画面の高さだけ空け、読んでいる見出しが移るようにする。
 * isLastShort のときは最後の節を短くし、末尾までスクロールしても最後の見出しが線を越えないようにする。
 */
function ArticleExample({
  items,
  isLastShort = false,
}: {
  items: TableOfContentsItem[];
  isLastShort?: boolean;
}) {
  return (
    <div className={styles["layout"]}>
      <div className={styles["side"]}>
        <TableOfContents headings={items} />
      </div>
      <article className={clsx(styles["article"], !isLastShort && styles["articleTall"])}>
        {items.map((item, index) => {
          const Heading = item.level === 2 ? "h2" : "h3";
          const isShort = isLastShort && index === items.length - 1;
          return (
            <section className={clsx(!isShort && styles["section"])} key={item.id}>
              <Heading
                className={item.level === 2 ? styles["heading2"] : styles["heading3"]}
                id={item.id}
              >
                {item.label}
              </Heading>
              <p className={styles["paragraph"]}>ダミーの本文。</p>
            </section>
          );
        })}
      </article>
    </div>
  );
}

const meta = {
  title: "コンポーネント/Case/TableOfContents",
  component: TableOfContents,
  args: { headings: ITEMS },
} satisfies Meta<typeof TableOfContents>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "デフォルト" };
export const Reading: Story = {
  name: "読んでいる見出しあり",
  render: (args) => <ArticleExample items={[...args.headings]} />,
  play: async ({ canvasElement }) => {
    canvasElement.ownerDocument.getElementById("state")?.scrollIntoView();
  },
};
export const ReadToEnd: Story = {
  name: "最後まで読んだ状態",
  render: (args) => <ArticleExample isLastShort items={[...args.headings]} />,
  play: async ({ canvasElement }) => {
    const { documentElement } = canvasElement.ownerDocument;
    documentElement.scrollTop = documentElement.scrollHeight;
  },
};
export const LongHeading: Story = {
  name: "長い見出しの hover",
  args: {
    headings: [
      { id: "overview", label: "認可コードフローの流れ", level: 2 },
      {
        id: "long",
        label: "認可サーバーがクライアントにコードを返し、クライアントがトークンと引き換えるまで",
        level: 2,
      },
    ],
  },
  parameters: { pseudo: { hover: true } },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
};
