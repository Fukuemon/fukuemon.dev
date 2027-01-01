import type { Meta, StoryObj } from "@storybook/react-vite";

import { SplitPane } from "./SplitPane";
import styles from "./SplitPane.stories.module.css";

const meta = {
  title: "コンポーネント/Base/SplitPane",
  component: SplitPane,
  args: {
    label: "エディタとプレビューの境界",
    primary: <p className={styles["text"]}>エディタ</p>,
    secondary: <p className={styles["text"]}>プレビュー</p>,
  },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SplitPane>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Horizontal: Story = { name: "左右に並べる" };
export const Vertical: Story = {
  name: "上下に並べる",
  args: {
    label: "エディタと端末の境界",
    orientation: "vertical",
    defaultSize: 70,
    secondary: <p className={styles["text"]}>端末</p>,
  },
};
export const Pixels: Story = {
  name: "左の領域の幅を px で決める",
  args: {
    label: "ファイルのツリーの幅",
    unit: "px",
    defaultSize: 220,
    primary: <p className={styles["text"]}>ファイル</p>,
  },
};
export const SecondaryCollapsed: Story = {
  name: "下の領域を畳む",
  args: {
    label: "エディタと端末の境界",
    orientation: "vertical",
    isSecondaryCollapsed: true,
    secondary: <p className={styles["text"]}>端末</p>,
  },
};
export const SurfaceHorizontal: Story = {
  name: "別の面の境で左右に並べる",
  args: { boundary: "surface" },
};
export const SurfaceVertical: Story = {
  name: "別の面の境で上下に並べる",
  args: { ...Vertical.args, boundary: "surface" },
};
export const Focus: Story = { name: "フォーカス", parameters: { pseudo: { focusVisible: true } } };

const LINES = Array.from({ length: 60 }, (_, i) => `${i + 1} 行目`);
const Lines = ({ name }: { name: string }) => (
  // エディタと端末のように、送る領域の中身はフォーカスを受ける
  // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
  <ol aria-label={name} className={styles["lines"]} data-focus-ring="outer" tabIndex={0}>
    {LINES.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ol>
);
export const Scroll: Story = {
  name: "中身を送る",
  args: { primary: <Lines name="エディタ" />, secondary: <Lines name="プレビュー" /> },
};
