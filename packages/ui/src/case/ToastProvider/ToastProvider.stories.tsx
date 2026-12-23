import type { Meta, StoryObj } from "@storybook/react-vite";
import { clsx } from "clsx";
import type { ReactElement } from "react";

import { Button } from "../../base/Button/Button";
import { AnchoredStatusBadge } from "../AnchoredStatusBadge/AnchoredStatusBadge";
import { ToastProvider, ToastViewport, useToast } from "./ToastProvider";
import styles from "./ToastProvider.stories.module.css";

type PaneProps = { width: "wide" | "embed" | "narrow" };

const widthClassName: Record<PaneProps["width"], string | undefined> = {
  wide: styles["wide"],
  embed: styles["embed"],
  narrow: styles["narrow"],
};

function Pane({ width }: PaneProps): ReactElement {
  const toast = useToast();
  return (
    <section aria-label="ログ" className={clsx(styles["pane"], widthClassName[width])}>
      <div className={styles["actions"]}>
        <AnchoredStatusBadge label="保存できません" title="SQL を保存できません" tone="warning">
          ブラウザの保存の領域が足りません。不要なタブを閉じてください。
        </AnchoredStatusBadge>
        <Button
          onClick={() =>
            toast.show({
              tone: "warning",
              title: "パッケージを入れる前に確かめてください",
              message: "install は記事の手順のパッケージだけにします。",
              urgency: "status",
            })
          }
          size="XS"
          variant="secondary"
        >
          注意を出す
        </Button>
        <Button
          onClick={() =>
            toast.show({
              tone: "danger",
              title: "初期状態に戻せませんでした",
              message: "もう一度試すか、ページを読み込み直してください。",
              urgency: "alert",
            })
          }
          size="XS"
          variant="secondary"
        >
          失敗を出す
        </Button>
      </div>
      <div className={styles["output"]}>
        <p>$ npm run dev</p>
        <ToastViewport testIds={{ toast: "toast", close: "toast-close" }} />
      </div>
    </section>
  );
}

const paneWidth = (value: unknown): PaneProps["width"] =>
  value === "embed" || value === "narrow" ? value : "wide";

const meta = {
  title: "コンポーネント/Case/ToastProvider",
  component: ToastProvider,
  args: { children: null },
  render: (_args, { parameters }) => (
    <ToastProvider>
      <div className={styles["frame"]}>
        <Pane width={paneWidth(parameters["paneWidth"])} />
      </div>
    </ToastProvider>
  ),
} satisfies Meta<typeof ToastProvider>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: "知らせが無い" };
const showFailure: NonNullable<Story["play"]> = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "失敗を出す" }));
};

export const Shown: Story = { name: "知らせを出している", play: showFailure };
export const Embedded: Story = {
  name: "記事に埋め込んだ 640px の枠",
  parameters: { paneWidth: "embed" },
  play: showFailure,
};
export const Narrow: Story = {
  name: "320px の幅",
  parameters: { paneWidth: "narrow" },
  play: showFailure,
};
export const DetailOpen: Story = {
  name: "詳細を開いている間は隠す",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "失敗を出す" }));
    await userEvent.click(canvas.getByRole("button", { name: "保存できません" }));
  },
};
