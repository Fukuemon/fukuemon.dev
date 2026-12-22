import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { fn } from "storybook/test";

import { TerminalKeyBar } from "./TerminalKeyBar";
import styles from "./TerminalKeyBar.stories.module.css";

const optionalHandlers: Pick<ComponentProps<typeof TerminalKeyBar>, "onPaste"> = {
  onPaste: fn(),
};

const meta = {
  title: "コンポーネント/Case/TerminalKeyBar",
  component: TerminalKeyBar,
  args: {
    ...optionalHandlers,
    modifiers: { ctrl: false, alt: false, shift: false },
    onModifiersChange: fn(),
    onKey: fn(),
    onSelect: fn(),
    touchOnly: false,
  },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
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
    const [modifiers, setModifiers] = useState(args.modifiers);
    return (
      <TerminalKeyBar
        {...args}
        modifiers={modifiers}
        onModifiersChange={(next) => {
          setModifiers(next);
          args.onModifiersChange(next);
        }}
      />
    );
  },
};
export const Modifiers: Story = {
  name: "修飾のキーを押した後",
  args: { modifiers: { ctrl: true, alt: true, shift: false } },
};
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
