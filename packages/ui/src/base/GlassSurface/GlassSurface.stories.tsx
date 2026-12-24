import type { Meta, StoryObj } from "@storybook/react-vite";

import { GlassSurface } from "./GlassSurface";
import styles from "./GlassSurface.stories.module.css";

const meta = {
  title: "コンポーネント/Base/GlassSurface",
  component: GlassSurface,
  args: {
    shape: "menu",
    as: "div",
  },
  decorators: [
    (Story) => (
      <div className={styles["stage"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GlassSurface>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Menu: Story = {
  name: "メニュー（20px）",
  args: {
    shape: "menu",
    children: (
      <div className={styles["content"]}>
        <p className={styles["title"]}>表示の設定</p>
        <p className={styles["body"]}>操作の面だけに使う透過ガラスの面</p>
      </div>
    ),
  },
};

export const Pill: Story = {
  name: "カプセル形（高さの半分）",
  args: {
    shape: "pill",
    children: (
      <div className={styles["contentPill"]}>
        <span className={styles["accent"]}>実行</span>
        <span className={styles["body"]}>リセット</span>
      </div>
    ),
  },
};

export const Bar: Story = {
  name: "帯（角丸なし）",
  args: {
    shape: "bar",
    as: "header",
    children: (
      <div className={styles["content"]}>
        <p className={styles["title"]}>ヘッダーの帯</p>
        <p className={styles["body"]}>スクロール時に背景を柔らかく透かす</p>
      </div>
    ),
  },
};

export const Sheet: Story = {
  name: "引き上がる面（上端 26px / PC 18px）",
  args: {
    shape: "sheet",
    as: "section",
    "aria-label": "引き上がる面の見本",
    children: (
      <div className={styles["content"]}>
        <p className={styles["title"]}>引き上がる面の外側</p>
        <p className={styles["body"]}>狭い画面では上端 26px、広い画面では 18px で丸める</p>
      </div>
    ),
  },
};

export const Dark: Story = {
  name: "ダーク",
  globals: { theme: "ダーク" },
  args: {
    shape: "menu",
    children: (
      <div className={styles["content"]}>
        <p className={styles["title"]}>ダークの透過ガラス</p>
        <p className={styles["body"]}>濃い面と内縁で重なりを示す</p>
      </div>
    ),
  },
};
