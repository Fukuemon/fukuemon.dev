import type { Meta, StoryObj } from "@storybook/react-vite";

import { LinkCard } from "./LinkCard";
import styles from "./LinkCard.stories.module.css";

const meta = {
  title: "コンポーネント/Base/LinkCard",
  component: LinkCard,
  args: {
    href: "#react-vite",
    title: "React（Vite）",
    description: "React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。",
    technologies: ["React", "Vite"],
  },
  render: (args) => (
    <ul className={styles["list"]}>
      <li>
        <LinkCard {...args} />
      </li>
    </ul>
  ),
} satisfies Meta<typeof LinkCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Hover: Story = { parameters: { pseudo: { hover: true } } };
export const Focus: Story = { parameters: { pseudo: { focusVisible: true } } };
export const Grid: Story = {
  render: (args) => (
    <ul className={styles["list"]}>
      <li>
        <LinkCard {...args} />
      </li>
      <li>
        <LinkCard
          href="#node-http"
          title="Node の HTTP サーバー"
          description="Node.js のコードを書き、サーバーをブラウザの中で動かします。"
          technologies={["Node.js"]}
        />
      </li>
    </ul>
  ),
};
