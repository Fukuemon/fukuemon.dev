import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { Button } from "../../base/Button/Button";
import { FileDrawer } from "./FileDrawer";
import styles from "./FileDrawer.stories.module.css";

/** 開くボタンとドロワーの組。閉じた後のフォーカスの戻り先を確かめるのに使う。 */
function FileDrawerExample({ initialOpen = false }: { initialOpen?: boolean }) {
  const [isOpen, setOpen] = useState(initialOpen);
  return (
    <>
      <Button onClick={() => setOpen(true)} variant="secondary">
        ファイルを開く
      </Button>
      <FileDrawer
        description="ファイルを選ぶと、エディタで開きます"
        initialFocus='[aria-current="true"]'
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        title="Node の実行環境"
      >
        <ul className={styles["list"]}>
          {["index.js", "package.json"].map((name) => (
            <li key={name}>
              <button
                aria-current={name === "package.json" ? "true" : undefined}
                className={styles["item"]}
                data-focus-ring="outer"
                onClick={() => setOpen(false)}
                type="button"
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      </FileDrawer>
    </>
  );
}

const meta = {
  title: "コンポーネント/Case/FileDrawer",
  component: FileDrawerExample,
  // showModal は文書の全体を操作できなくするので、Docs のページでは story ごとに iframe で描く
  parameters: { docs: { story: { inline: false, iframeHeight: 480 } } },
} satisfies Meta<typeof FileDrawerExample>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Closed: Story = {};
export const Open: Story = { args: { initialOpen: true } };
