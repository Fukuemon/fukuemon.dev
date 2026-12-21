import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PaneTabs, type PaneTabsPlacement } from "./PaneTabs";
import styles from "./PaneTabs.stories.module.css";

const icon = (d: string) => (
  <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 20 20" width="20">
    <path d={d} stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

/** 選んだペインを保つ組。タブを替えても、隠したペインの入力が残ることを確かめるのに使う。 */
function PaneTabsExample({
  placement,
  narrow = false,
}: {
  placement: PaneTabsPlacement;
  /** 幅 320px で、タブを 6 つ並べて帯を超えさせる。 */
  narrow?: boolean;
}) {
  const [selected, setSelected] = useState("editor");
  return (
    <div className={narrow ? styles["frameNarrow"] : styles["frame"]}>
      <PaneTabs
        items={[
          {
            id: "editor",
            label: "エディタ",
            icon: icon("M7.5 6L3.5 10l4 4M12.5 6l4 4-4 4"),
            content: (
              <label className={styles["field"]}>
                エディタの中身
                <input className={styles["input"]} defaultValue="" />
              </label>
            ),
          },
          {
            id: "terminal",
            label: "端末",
            icon: icon("M3.5 6l4 4-4 4M9.5 14.5h7"),
            content: <p className={styles["text"]}>~/project</p>,
          },
          {
            id: "preview",
            label: "プレビュー",
            icon: icon("M2.75 3.75h14.5v12.5H2.75zM2.75 7.25h14.5"),
            content: <p className={styles["text"]}>Hello from Node</p>,
          },
          ...(narrow
            ? [
                {
                  id: "console",
                  label: "コンソール",
                  icon: icon("M3.5 6l4 4-4 4M9.5 14.5h7"),
                  content: <p className={styles["text"]}>console.log</p>,
                },
                {
                  id: "network",
                  label: "通信",
                  icon: icon("M3 10h14M12 5l5 5-5 5"),
                  content: <p className={styles["text"]}>GET /</p>,
                },
                {
                  id: "sql",
                  label: "SQL",
                  icon: icon("M3.5 5.5h13v9h-13z"),
                  content: <p className={styles["text"]}>SELECT 1</p>,
                },
              ]
            : []),
        ]}
        label="ペイン"
        leading={
          <button
            aria-label="ファイル"
            className={styles["leading"]}
            data-focus-ring="outer"
            type="button"
          >
            {icon("M2.75 4.75h5l1.5 1.5h8v9h-14.5z")}
          </button>
        }
        onSelect={setSelected}
        placement={placement}
        selectedId={selected}
      />
    </div>
  );
}

const meta = {
  title: "コンポーネント/Case/PaneTabs",
  component: PaneTabsExample,
} satisfies Meta<typeof PaneTabsExample>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Bottom: Story = { args: { placement: "bottom" } };
export const BottomOverflow: Story = { args: { placement: "bottom", narrow: true } };
export const Start: Story = { args: { placement: "start" } };
export const Top: Story = { args: { placement: "top" } };
