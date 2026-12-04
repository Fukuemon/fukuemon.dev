import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";

import { TerminalKeyBar } from "./TerminalKeyBar";

const meta = {
  title: "コンポーネント/Case/TerminalKeyBar",
  component: TerminalKeyBar,
  args: {
    ctrl: false,
    onCtrlChange: fn(),
    onKey: fn(),
    onPaste: fn(),
    onSelect: fn(),
    touchOnly: false,
  },
  decorators: [
    (Story) => (
      <div className="w-[375px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TerminalKeyBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "キーの行",
  render: function Render(args) {
    const [ctrl, setCtrl] = useState(args.ctrl);
    return (
      <TerminalKeyBar
        {...args}
        ctrl={ctrl}
        onCtrlChange={(next) => {
          setCtrl(next);
          args.onCtrlChange(next);
        }}
      />
    );
  },
};
export const Ctrl: Story = { name: "Ctrl を押した後", args: { ctrl: true } };
export const PasteFailed: Story = {
  name: "貼り付けの失敗",
  args: { message: "貼り付けられませんでした" },
};
export const WithoutPaste: Story = {
  name: "クリップボードを読めないブラウザ",
  args: { onPaste: undefined },
};
export const TouchOnly: Story = {
  name: "マウスで操作する端末",
  args: { touchOnly: true },
};
