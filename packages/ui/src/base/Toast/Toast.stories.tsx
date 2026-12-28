import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import { Toast, type ToastProps, type ToastUndoAction, type ToastFailureAction } from "./Toast";
import styles from "./Toast.stories.module.css";

// constraint: Storybook の args の型は、合併型の props を never にするので、平らな形に直して渡す
type StoryProps = Omit<ToastProps, "undo" | "action"> & {
  undo?: ToastUndoAction | undefined;
  action?: ToastFailureAction | undefined;
};

function StoryToast({ tone, undo, action, ...props }: StoryProps) {
  return action === undefined ? (
    <Toast {...props} tone={tone} undo={undo} />
  ) : (
    <Toast {...props} action={action} tone="danger" />
  );
}

const meta = {
  title: "コンポーネント/Base/Toast",
  component: StoryToast,
  args: {
    tone: "warning",
    title: "読み込み直すと、保存していない変更が消えます",
    message: undefined,
  },
  decorators: [
    (Story) => (
      <div className={styles["wide"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StoryToast>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Danger: Story = {
  name: "失敗",
  args: {
    tone: "danger",
    title: "初期状態に戻せませんでした",
    message: undefined,
    onClose: fn(),
  },
};

export const Warning: Story = {
  name: "注意",
  args: {
    tone: "warning",
    title: "読み込み直すと、保存していない変更が消えます",
    message: undefined,
    onClose: fn(),
  },
};

export const Info: Story = {
  name: "お知らせ",
  args: {
    tone: "info",
    title: "パッケージを入れる前に確かめてください",
    message: undefined,
    onClose: fn(),
  },
};

export const Success: Story = {
  name: "完了",
  args: {
    tone: "success",
    title: "保存しました",
    message: undefined,
  },
};

export const WithUndo: Story = {
  name: "「取り消す」付き",
  args: {
    tone: "success",
    title: "初期の状態に戻しました",
    message: undefined,
    undo: { onAction: fn() },
  },
};

export const WithMessage: Story = {
  name: "本文付き",
  args: {
    tone: "danger",
    title: "保存できませんでした",
    message: "「保存」を押して、もう一度試してください。",
    onClose: fn(),
  },
};

export const WithAction: Story = {
  name: "復帰の操作付き",
  args: {
    tone: "danger",
    title: "保存できませんでした",
    message: "「保存」を押して、もう一度試してください。",
    action: { label: "保存", onAction: fn() },
    onClose: fn(),
  },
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
    onClose: fn(),
  },
};
