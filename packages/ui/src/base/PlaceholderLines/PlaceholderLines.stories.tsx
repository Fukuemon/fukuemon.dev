import type { Meta, StoryObj } from "@storybook/react-vite";

import { PlaceholderLines } from "./PlaceholderLines";

const meta = {
  title: "コンポーネント/Base/PlaceholderLines",
  component: PlaceholderLines,
  args: { count: 6 },
} satisfies Meta<typeof PlaceholderLines>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "デフォルト" };
export const Many: Story = { name: "8 行", args: { count: 8 } };
