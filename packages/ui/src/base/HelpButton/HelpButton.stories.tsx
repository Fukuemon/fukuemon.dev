import type { Meta, StoryObj } from "@storybook/react-vite";

import { HelpButton } from "./HelpButton";
import styles from "./HelpButton.stories.module.css";

const meta = {
  title: "コンポーネント/Base/HelpButton",
  component: HelpButton,
  args: {
    label: "エディタの操作のヘルプ",
    children: "Tab でインデントし、Esc の後の Tab でエディタの外へ移ります。",
  },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HelpButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Closed: Story = { name: "閉じている" };
const openPanel: NonNullable<Story["play"]> = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "エディタの操作のヘルプ" }));
};

export const Open: Story = { name: "開いている", play: openPanel };
export const Compact: Story = { name: "compact", args: { density: "compact" } };
export const Above: Story = {
  name: "上に開く",
  decorators: [
    (Story) => (
      <div className={styles["below"]}>
        <Story />
      </div>
    ),
  ],
  args: { density: "compact", placement: "top" },
  play: openPanel,
};
