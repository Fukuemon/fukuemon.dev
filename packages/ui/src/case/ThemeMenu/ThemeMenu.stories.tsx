import type { Meta, StoryObj } from "@storybook/react-vite";

import { ThemeMenu } from "./ThemeMenu";

const meta = {
  title: "コンポーネント/Case/ThemeMenu",
  component: ThemeMenu,
} satisfies Meta<typeof ThemeMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "閉じている" };
export const Compact: Story = { name: "compact", args: { density: "compact" } };
