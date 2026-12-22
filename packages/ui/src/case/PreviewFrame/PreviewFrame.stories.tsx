import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { fn } from "storybook/test";

import { DummyPreview } from "../ToolPane/fixtures";
import { PreviewFrame } from "./PreviewFrame";
import styles from "./PreviewFrame.stories.module.css";

const optionalHandlers: Pick<
  ComponentProps<typeof PreviewFrame>,
  "onReload" | "onNavigate" | "onOpenTab"
> = {
  onReload: fn(),
  onNavigate: fn(),
  onOpenTab: fn(),
};

const meta = {
  title: "コンポーネント/Case/PreviewFrame",
  component: PreviewFrame,
  args: {
    ...optionalHandlers,
    url: "localhost:3000/",
    openTabDescription: "同じブラウザでだけ開けます",
    children: <DummyPreview />,
  },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PreviewFrame>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "開いている" };
export const Empty: Story = {
  name: "空",
  args: {
    url: "about:blank",
    onReload: undefined,
    onNavigate: undefined,
    onOpenTab: undefined,
    children: <iframe title="プレビューの画面" />,
  },
};
export const Pending: Story = { name: "起動を待つ空", args: { state: { kind: "pending" } } };
export const Loading: Story = {
  name: "読み込み中",
  args: { state: { kind: "loading", label: "サーバーの起動を待っています" } },
};
export const Error: Story = {
  name: "エラー",
  args: { state: { kind: "error", title: "プレビューを開けませんでした" } },
};
export const LongUrl: Story = {
  name: "長い URL",
  args: {
    url: `localhost:3000/callback?${Array.from({ length: 10 }, (_, i) => `param${i}=value-${i}`).join("&")}`,
  },
};
