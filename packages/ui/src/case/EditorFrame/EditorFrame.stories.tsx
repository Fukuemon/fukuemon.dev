import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { DummyEngine, SOURCE_LINES } from "../ToolPane/fixtures";
import { type EditorFile, EditorFrame, type EditorFrameProps } from "./EditorFrame";
import styles from "./EditorFrame.stories.module.css";

const FILES: EditorFile[] = [
  { id: "server.js", label: "server.js" },
  { id: "package.json", label: "package.json" },
];

/** 開いたファイルと選んだファイルを state で持つ例。 */
function EditorFrameExample(
  props: Pick<
    EditorFrameProps,
    | "files"
    | "state"
    | "status"
    | "themeName"
    | "minBodyHeight"
    | "emptyMessage"
    | "tabsTestId"
    | "withoutTabs"
  > & {
    isClosable?: boolean;
  },
) {
  const [files, setFiles] = useState(props.files);
  const [selectedId, setSelectedId] = useState(props.files[0]?.id);
  return (
    <EditorFrame
      files={files}
      onClose={
        props.isClosable
          ? (id) => setFiles((current) => current.filter((file) => file.id !== id))
          : undefined
      }
      onSelect={setSelectedId}
      selectedId={selectedId}
      state={props.state}
      status={props.status}
      themeName={props.themeName}
      minBodyHeight={props.minBodyHeight}
      emptyMessage={props.emptyMessage}
      tabsTestId={props.tabsTestId}
      withoutTabs={props.withoutTabs}
    >
      {(theme, file) => (
        <DummyEngine
          label={`${file.label} のコード`}
          lines={SOURCE_LINES}
          theme={theme}
          variant="source"
        />
      )}
    </EditorFrame>
  );
}

const meta = {
  title: "コンポーネント/Case/EditorFrame",
  component: EditorFrameExample,
  args: { files: FILES },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EditorFrameExample>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "ファイルを開いている" };
export const Closable: Story = { name: "閉じられるタブ", args: { isClosable: true } };
export const Empty: Story = { name: "空", args: { files: [] } };
export const Short: Story = {
  name: "低い枠",
  args: { minBodyHeight: "none" },
  decorators: [
    (Story) => (
      <div className={styles["short"]}>
        <Story />
      </div>
    ),
  ],
};
export const WithoutTabs: Story = { name: "タブの並びが無い", args: { withoutTabs: true } };
export const Pending: Story = { name: "起動を待つ空", args: { state: { kind: "pending" } } };
export const Loading: Story = {
  name: "読み込み中",
  args: { state: { kind: "loading", label: "エディタを読み込んでいます" } },
};
export const Error: Story = {
  name: "エラー",
  args: { state: { kind: "error", title: "エディタを読み込めませんでした" } },
};
