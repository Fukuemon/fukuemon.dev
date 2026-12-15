import type { Meta, StoryObj } from "@storybook/react-vite";
import { clsx } from "clsx";
import type { ReactElement } from "react";

import { Button } from "../../base/Button/Button";
import { AnchoredStatusBadge } from "../AnchoredStatusBadge/AnchoredStatusBadge";
import { ToastProvider, ToastViewport, useToast } from "./ToastProvider";

type PaneProps = { width: "wide" | "embed" | "narrow" };

const widthClassName: Record<PaneProps["width"], string> = {
  wide: "w-full max-w-4xl",
  embed: "w-160",
  narrow: "w-full max-w-80",
};

function Pane({ width }: PaneProps): ReactElement {
  const toast = useToast();
  return (
    <section
      aria-label="ログ"
      className={clsx("flex h-80 flex-col border border-border bg-surface", widthClassName[width])}
    >
      <div className="flex min-h-7 flex-wrap items-center justify-end gap-3 px-2 py-1">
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
      <div className="relative min-h-0 flex-1 p-2 text-body-compact text-text">
        <p>$ npm run dev</p>
        <ToastViewport testIds={{ toast: "toast", close: "toast-close" }} />
      </div>
    </section>
  );
}

const meta = {
  title: "コンポーネント/Case/ToastProvider",
  component: ToastProvider,
  args: { children: null },
  render: (_args, { parameters }) => (
    <ToastProvider>
      <div className="p-4">
        <Pane width={(parameters["paneWidth"] as PaneProps["width"] | undefined) ?? "wide"} />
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
