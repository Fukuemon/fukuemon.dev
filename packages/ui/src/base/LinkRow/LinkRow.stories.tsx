import type { Meta, StoryObj } from "@storybook/react-vite";

import { LinkRow } from "./LinkRow";
import styles from "./LinkRow.stories.module.css";

const meta = {
  title: "コンポーネント/Base/LinkRow",
  component: LinkRow,
  args: {
    href: "#react-vite",
    title: "React（Vite）",
    description: "React のコンポーネントを書き、Vite の開発サーバーで表示を確かめます。",
    technologies: ["React", "Vite"],
  },
  render: (args) => (
    <ul className={styles["list"]}>
      <li>
        <LinkRow {...args} />
      </li>
    </ul>
  ),
} satisfies Meta<typeof LinkRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Hover: Story = { parameters: { pseudo: { hover: true } } };
export const Focus: Story = { parameters: { pseudo: { focusVisible: true } } };
export const Grid: Story = {
  render: (args) => (
    <ul className={styles["list"]}>
      <li>
        <LinkRow {...args} />
      </li>
      <li>
        <LinkRow
          href="#node-http"
          title="Node の HTTP サーバー"
          description="Node.js のコードを書き、サーバーをブラウザの中で動かします。"
          technologies={["Node.js"]}
        />
      </li>
    </ul>
  ),
};
