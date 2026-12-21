import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import { Toast } from "./Toast";
import styles from "./Toast.stories.module.css";

const meta = {
  title: "コンポーネント/Base/Toast",
  component: Toast,
  args: {
    tone: "warning",
    title: "読み込み直すと、保存していない変更が消えます",
    message: "iPhone と iPad では、画面を閉じると実行環境が止まります。",
    onClose: fn(),
  },
  decorators: [
    (Story) => (
      <div className={styles["wide"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Toast>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Warning: Story = { name: "注意" };
export const Danger: Story = {
  name: "エラー",
  args: {
    tone: "danger",
    title: "初期状態に戻せませんでした",
    message: "もう一度試すか、ページを読み込み直してください。",
  },
};
export const Info: Story = {
  name: "情報",
  args: { tone: "info", title: "パッケージを入れる前に確かめてください", message: undefined },
};
export const Success: Story = {
  name: "成功",
  args: { tone: "success", title: "初期状態に戻しました", message: undefined },
};
export const Narrow: Story = {
  name: "320px の幅",
  decorators: [
    (Story) => (
      <div className={styles["inset"]}>
        <Story />
      </div>
    ),
  ],
  args: {
    tone: "danger",
    title: "初期状態に戻せませんでした。ファイルの書き込みが拒否されました",
    message:
      "EACCES: permission denied, open '/home/projects/sample/node_modules/.package-lock.json'",
  },
};
