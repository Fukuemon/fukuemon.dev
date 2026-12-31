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
export const Icon: Story = {
  name: "印のボタン",
  args: {
    label: "明るさ: 自動",
    icon: (
      <svg aria-hidden="true" data-testid="action-menu-icon" height="20" width="20">
        <circle cx="10" cy="10" fill="currentColor" r="7" />
      </svg>
    ),
  },
};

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

export const TriggerLarge: Story = {
  name: "大きい開くボタン",
  args: { density: "compact", triggerSize: "large" },
};
export const TextButtonInherit: Story = {
  name: "周りの字を引き継ぐ文字のボタン",
  args: { ...TextButton.args, density: "compact", triggerSize: "large", triggerFont: "inherit" },
  decorators: [
    (Story) => (
      <div className={styles["frameTitle"]}>
        <Story />
      </div>
    ),
  ],
};

export const LinkAndGroups: Story = {
  name: "リンクと見出し",
  args: {
    label: "画面の操作",
    items: [
      { id: "save", label: "保存", onSelect: fn() },
      { id: "articles", label: "記事", href: "#articles", group: { id: "site" } },
      ...["自動", "ライト", "ダーク"].map((label, index) => ({
        id: label,
        label,
        isChecked: index === 0,
        onSelect: fn(),
        group: { id: "theme", heading: "明るさ" },
      })),
      { id: "reset", label: "初期の状態に戻す", onSelect: fn(), isDanger: true },
    ],
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "画面の操作" }));
  },
};
