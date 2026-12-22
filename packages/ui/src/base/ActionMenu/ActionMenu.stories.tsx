import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import { ActionMenu } from "./ActionMenu";
import styles from "./ActionMenu.stories.module.css";

const meta = {
  title: "コンポーネント/Base/ActionMenu",
  component: ActionMenu,
  args: {
    label: "記録の操作",
    items: [
      { id: "copy", label: "curl のコマンドをコピーする", onSelect: fn() },
      { id: "replay", label: "もう一度送る", onSelect: fn() },
      { id: "delete", label: "記録を消す", onSelect: fn(), isDanger: true },
    ],
  },
  decorators: [
    (Story) => (
      <div className={styles["frameEnd"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ActionMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Closed: Story = {};
export const Open: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "記録の操作" }));
  },
};
export const Compact: Story = { name: "compact", args: { density: "compact" } };

const startDecorator: NonNullable<Story["decorators"]> = [
  (Story) => (
    <div className={styles["frameStart"]}>
      <Story />
    </div>
  ),
];

const samples = [
  { id: "react-vite", label: "React（Vite）", onSelect: fn(), isChecked: false },
  { id: "react-hono", label: "React と Hono", onSelect: fn(), isChecked: false },
  { id: "hono", label: "Hono", onSelect: fn(), isChecked: false },
  { id: "node-http", label: "Node の HTTP サーバー", onSelect: fn(), isChecked: true },
  { id: "postgresql", label: "PostgreSQL", onSelect: fn(), isChecked: false },
];

export const TextButton: Story = {
  name: "文字のボタン",
  args: {
    label: "サンプルを切り替える",
    buttonText: "Node の HTTP サーバー",
    align: "start",
    items: samples,
  },
  decorators: startDecorator,
};
export const TextButtonCompact: Story = {
  name: "文字のボタンの compact",
  args: { ...TextButton.args, density: "compact" },
  decorators: startDecorator,
};
