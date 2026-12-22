import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "../../base/Button/Button";
import { AnchoredStatusBadge } from "./AnchoredStatusBadge";
import styles from "./AnchoredStatusBadge.stories.module.css";

const meta = {
  title: "コンポーネント/Case/AnchoredStatusBadge",
  component: AnchoredStatusBadge,
  args: {
    tone: "danger",
    label: "起動に失敗",
    title: "起動のコマンドが失敗しました",
    children: "npm run dev が終了コード 1 で終わりました。端末の出力を確かめてください。",
  },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AnchoredStatusBadge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Danger: Story = { name: "エラー" };
export const Warning: Story = {
  name: "注意",
  args: {
    tone: "warning",
    label: "保存できません",
    title: "SQL を保存できません",
    children: "ブラウザの保存の領域が足りません。",
  },
};
export const Info: Story = {
  name: "情報",
  args: {
    tone: "info",
    label: "初期ファイルを変更",
    title: "記事の初期ファイルから変わっています",
    children: "初期状態に戻すと、記事のファイルに戻ります。",
  },
};
export const Success: Story = {
  name: "成功",
  args: {
    tone: "success",
    label: "接続中",
    title: "DB に接続しています",
    children: "PGlite が動いています。",
  },
};
const openBadge: NonNullable<Story["play"]> = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "起動に失敗" }));
};

export const Open: Story = { name: "開いている", play: openBadge };
export const WithAction: Story = {
  name: "復帰の操作を置いて開いている",
  args: {
    label: "DB 停止",
    title: "DB が止まりました",
    children: (
      <div className={styles["action"]}>
        <p>ページの PGlite が応答しません。</p>
        <Button size="XS" variant="secondary">
          起動し直す
        </Button>
      </div>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "DB 停止" }));
  },
};
export const AtLeftEdge: Story = {
  name: "左端のバッジから右端にそろえて開いている",
  decorators: [
    (Story) => (
      <div className={styles["atStart"]}>
        <Story />
      </div>
    ),
  ],
  play: openBadge,
};
export const AtRightEdge: Story = {
  name: "右端のバッジから左端にそろえて開いている",
  args: { align: "start" },
  play: openBadge,
};
