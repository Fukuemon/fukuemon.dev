import type { Meta, StoryObj } from "@storybook/react-vite";

import { Link } from "./Link";
import styles from "./Link.stories.module.css";

const meta = {
  title: "コンポーネント/Base/Link",
  component: Link,
  args: { href: "#article", children: "認可コードフローの記事" },
  render: (args) => (
    <p className={styles["text"]}>
      詳しくは <Link {...args} />
      {" を読む。"}
    </p>
  ),
} satisfies Meta<typeof Link>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Hover: Story = { parameters: { pseudo: { hover: true } } };
export const Focus: Story = { parameters: { pseudo: { focusVisible: true } } };
export const Wrapped: Story = {
  args: { children: "認可コードフローで、認可サーバーがクライアントにコードを返すまでの記事" },
  parameters: { pseudo: { hover: true } },
  render: (args) => (
    <p className={styles["textNarrow"]}>
      詳しくは <Link {...args} /> を読む。
    </p>
  ),
};
export const Standalone: Story = {
  args: { isStandalone: true },
  render: (args) => (
    <ul className={styles["listWide"]}>
      <li className={styles["item"]}>
        <Link {...args} />
        <span className={styles["date"]}>2026-11-13</span>
      </li>
    </ul>
  ),
};
export const StandaloneWrapped: Story = {
  args: {
    isStandalone: true,
    children: "認可コードフローで、認可サーバーがクライアントにコードを返すまでの記事",
  },
  parameters: { pseudo: { hover: true } },
  render: (args) => (
    <ul className={styles["listNarrow"]}>
      <li className={styles["item"]}>
        <Link {...args} />
        <span className={styles["dateFixed"]}>2026-11-13</span>
      </li>
    </ul>
  ),
};
export const LargeTarget: Story = {
  args: { isStandalone: true, isLargeTarget: true, children: "Go" },
  render: (args) => (
    <ul className={styles["listRuled"]}>
      <li className={styles["itemLarge"]}>
        <Link {...args} />
      </li>
    </ul>
  ),
};
export const LargeTargetHover: Story = {
  ...LargeTarget,
  parameters: { pseudo: { hover: true } },
};
export const LargeTargetFocus: Story = {
  ...LargeTarget,
  parameters: { pseudo: { focusVisible: true } },
};
export const External: Story = {
  args: { href: "https://design.digital.go.jp/dads/", isExternal: true, children: "DADS" },
};
