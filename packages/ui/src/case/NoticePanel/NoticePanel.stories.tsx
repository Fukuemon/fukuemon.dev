import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import type { NoticeHistoryItem, NoticeItem } from "../ToastProvider/notice-types";
import { NoticePanel } from "./NoticePanel";

const FIVE_ITEMS: readonly NoticeItem[] = [
  {
    id: "save-failed",
    kind: "danger",
    label: "保存失敗",
    title: "保存できませんでした",
    message: "「保存」を押して、もう一度試してください。",
    action: { label: "保存", onAction: fn() },
  },
  {
    id: "install-failed",
    kind: "danger",
    label: "install 失敗",
    title: "パッケージを入れられませんでした",
    message: "ネットワーク接続を確認してから、もう一度試してください。",
  },
  {
    id: "not-persisted",
    kind: "warning",
    label: "未保存",
    title: "追加したパッケージは保存されません",
    message: "このタブを閉じると、追加したパッケージは消えます。",
  },
  {
    id: "transaction",
    kind: "warning",
    label: "トランザクション中",
    title: "トランザクションを開いています",
    message: "COMMIT か ROLLBACK を実行するまで変更は確定しません。",
  },
  {
    id: "version-changed",
    kind: "info",
    label: "記事の変更",
    title: "記事の初期ファイルが変わりました",
    message: "前に保存したファイルを開いています。",
  },
];

const PAST_ITEMS: readonly NoticeHistoryItem[] = [
  {
    id: "reload-notice",
    kind: "warning",
    title: "メモリが足りなくなり、ページを読み込み直しました",
    message: "保存したファイルを開き直しました。",
    timestamp: "14:18",
  },
  {
    id: "packages-reset",
    kind: "info",
    title: "追加したパッケージを元に戻しました",
    timestamp: "14:10",
  },
];

const meta = {
  title: "コンポーネント/Case/NoticePanel",
  component: NoticePanel,
  args: {
    isOpen: true,
    placement: "inline",
    items: [],
    history: [],
    onClose: fn(),
  },
} satisfies Meta<typeof NoticePanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  name: "空",
};

export const FiveItems: Story = {
  name: "5 件",
  args: {
    items: FIVE_ITEMS,
    history: PAST_ITEMS,
  },
};
