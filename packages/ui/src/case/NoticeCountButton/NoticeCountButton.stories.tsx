import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import type { NoticeItem } from "../ToastProvider/notice-types";
import { NoticeCountButton } from "./NoticeCountButton";

const SINGLE_ITEM: readonly NoticeItem[] = [
  {
    id: "save-failed",
    kind: "danger",
    label: "保存失敗",
    title: "保存できませんでした",
    message: "「保存」を押して、もう一度試してください。",
  },
];

const FIVE_ITEMS: readonly NoticeItem[] = [
  {
    id: "save-failed",
    kind: "danger",
    label: "保存失敗",
    title: "保存できませんでした",
  },
  {
    id: "install-failed",
    kind: "danger",
    label: "install 失敗",
    title: "パッケージを入れられませんでした",
  },
  {
    id: "not-persisted",
    kind: "warning",
    label: "未保存",
    title: "追加したパッケージは保存されません",
  },
  {
    id: "transaction",
    kind: "warning",
    label: "トランザクション中",
    title: "トランザクションを開いています",
  },
  {
    id: "version-changed",
    kind: "info",
    label: "記事の変更",
    title: "記事の初期ファイルが変わりました",
  },
];

const meta = {
  title: "コンポーネント/Case/NoticeCountButton",
  component: NoticeCountButton,
  args: {
    items: SINGLE_ITEM,
    isOpen: false,
    onClick: fn(),
  },
} satisfies Meta<typeof NoticeCountButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Single: Story = {
  name: "1 件",
};

export const Five: Story = {
  name: "5 件（失敗 2 注意 2 お知らせ 1）",
  args: {
    items: FIVE_ITEMS,
  },
};

export const Floating: Story = {
  name: "浮かべる",
  args: {
    isFloating: true,
  },
};

export const Expanded: Story = {
  name: "開いている",
  args: {
    items: FIVE_ITEMS,
    isOpen: true,
  },
};
