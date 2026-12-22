import type { Meta, StoryObj } from "@storybook/react-vite";

import { LiveRegion } from "./LiveRegion";
import styles from "./LiveRegion.stories.module.css";

const meta = {
  title: "コンポーネント/Base/LiveRegion",
  component: LiveRegion,
  decorators: [
    (Story) => (
      <div className={styles["note"]}>
        <p>読み上げだけの領域なので、画面には何も出ない。</p>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LiveRegion>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: "空" };
export const Status: Story = {
  name: "status で読み上げる",
  args: {
    announcement: { id: 1, text: "読み込み直すと保存していない変更が消えます", urgency: "status" },
  },
};
export const Alert: Story = {
  name: "alert で読み上げる",
  args: { announcement: { id: 2, text: "初期状態に戻せませんでした", urgency: "alert" } },
};
