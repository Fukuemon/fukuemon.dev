import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { Button } from "../Button/Button";
import { Popover, type PopoverProps, type PopoverTriggerProps } from "./Popover";
import styles from "./Popover.stories.module.css";

/** 開閉の状態を持つ例。 */
function Example({
  renderTrigger,
  children,
}: Required<Pick<PopoverProps, "renderTrigger">> & Pick<PopoverProps, "children">) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={setOpen}
      panelProps={{ className: styles["panel"], "data-focus-ring": "inset" }}
      renderTrigger={renderTrigger}
    >
      {children}
    </Popover>
  );
}

/** 開くボタンが開閉を切り替えない例。「説明を出す」で開き、「メニュー」を押すと閉じる。 */
function ExternalExample({ children }: Pick<PopoverProps, "children">) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} size="XS" variant="secondary">
        説明を出す
      </Button>
      <Popover
        isOpen={isOpen}
        onOpenChange={setOpen}
        panelProps={{ className: styles["panel"], "data-focus-ring": "inset" }}
        externalTrigger={{
          find: (root) => root.querySelector("button"),
          node: (
            <Button size="XS" variant="secondary">
              メニュー
            </Button>
          ),
        }}
      >
        {children}
      </Popover>
    </>
  );
}

const renderNameButton = (props: PopoverTriggerProps) => (
  <button {...props} type="button">
    名前
  </button>
);

const meta = {
  title: "コンポーネント/Base/Popover",
  component: Popover,
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;

type Story = StoryObj;

const content = "ボタンの下に開く面の内容です。";
const renderExample = () => <Example renderTrigger={renderNameButton}>{content}</Example>;

export const Closed: Story = { name: "閉じている", render: renderExample };
export const Open: Story = {
  name: "開いている",
  render: renderExample,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "名前" }));
  },
};
export const External: Story = {
  name: "ほかの操作で開く",
  render: () => <ExternalExample>{content}</ExternalExample>,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "説明を出す" }));
  },
};
