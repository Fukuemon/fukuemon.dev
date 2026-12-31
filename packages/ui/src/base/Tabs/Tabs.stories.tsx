import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { TextField } from "../TextField/TextField";
import { type TabItem, Tabs, type TabsProps } from "./Tabs";

const FILES: TabItem[] = [
  { id: "index", label: "index.ts", content: "index.ts の中身", closable: true },
  { id: "server", label: "server.ts", content: "server.ts の中身", closable: true },
  { id: "client", label: "client.ts", content: "client.ts の中身", closable: true },
];

/** 選んだタブと開いているタブを state で持つ例。 */
function TabsExample({
  items,
  panel,
  density,
  labelFont,
  hideSelection,
  toastAvoid,
}: {
  items: TabItem[];
  hideSelection?: boolean;
  toastAvoid?: TabsProps["toastAvoid"];
  panel?: TabsProps["panel"];
  density?: TabsProps["density"];
  labelFont?: TabsProps["labelFont"];
}) {
  const [open, setOpen] = useState(items);
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? "");
  return (
    <Tabs
      density={density}
      hideSelection={hideSelection}
      items={open}
      label="開いているファイル"
      labelFont={labelFont}
      onClose={(id) => {
        const rest = open.filter((item) => item.id !== id);
        setOpen(rest);
        if (id === selectedId) setSelectedId(rest[0]?.id ?? "");
      }}
      onSelect={setSelectedId}
      panel={panel}
      selectedId={selectedId}
      toastAvoid={toastAvoid}
    />
  );
}

const meta = {
  title: "コンポーネント/Base/Tabs",
  component: TabsExample,
  args: { items: FILES },
} satisfies Meta<typeof TabsExample>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Closable: Story = {};
export const Fixed: Story = {
  args: {
    items: [
      { id: "headers", label: "ヘッダ", content: "ヘッダの一覧" },
      { id: "body", label: "本文", content: "本文" },
      { id: "cookies", label: "Cookie", content: "Cookie の一覧" },
    ],
  },
};
export const Flush: Story = {
  name: "余白とフォーカスを持たないパネル",
  args: {
    panel: "flush",
    items: FILES.map((item) => ({
      ...item,
      content: <TextField label={`${item.label} の中身`} />,
    })),
  },
};
export const Compact: Story = { name: "compact", args: { density: "compact" } };
export const HiddenSelection: Story = {
  name: "選択中の印を出さない",
  args: { density: "compact", hideSelection: true },
};
export const CodeLabel: Story = {
  name: "等幅のタブ（code）",
  args: { density: "compact", labelFont: "code" },
};
export const ToastAvoid: Story = {
  name: "Toast が避けるタブの列",
  args: { density: "compact", toastAvoid: "bottom" },
};
