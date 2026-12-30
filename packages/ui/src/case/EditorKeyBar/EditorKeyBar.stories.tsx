import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import { Button } from "../../base/Button/Button";
import { EditorKeyBar } from "./EditorKeyBar";
import styles from "./EditorKeyBar.stories.module.css";

const meta = {
  title: "コンポーネント/Case/EditorKeyBar",
  component: EditorKeyBar,
  args: { onKey: fn(), onDismiss: fn() },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EditorKeyBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "キーの行",
  args: {
    actions: (
      <>
        <Button size="XS" variant="secondary">
          保存
        </Button>
        <Button size="XS">実行</Button>
      </>
    ),
  },
};

export const WithoutActions: Story = { name: "右端の操作を渡さない行" };
