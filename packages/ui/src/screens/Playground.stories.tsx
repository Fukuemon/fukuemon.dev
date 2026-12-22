import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import type { TreeNode } from "../base/TreeView/TreeView";
import { ConfirmDialog } from "../case/ConfirmDialog/ConfirmDialog";
import { type ConsoleEntry, ConsoleEntryList } from "../case/ConsoleEntryList/ConsoleEntryList";
import { ENTRIES, LONG_ENTRY } from "../case/ConsoleEntryList/fixtures";
import { type EditorFile, EditorFrame } from "../case/EditorFrame/EditorFrame";
import { FileTree } from "../case/FileTree/FileTree";
import { HttpExchangeDetail } from "../case/HttpExchangeDetail/HttpExchangeDetail";
import { HttpExchangeList, type HttpExchange } from "../case/HttpExchangeList/HttpExchangeList";
import { ACTORS, EXCHANGES, LONG_EXCHANGE } from "../case/HttpExchangeList/fixtures";
import { PreviewFrame } from "../case/PreviewFrame/PreviewFrame";
import { TerminalFrame } from "../case/TerminalFrame/TerminalFrame";
import { DummyEngine, DummyPreview, SOURCE_LINES, TERMINAL_LINES } from "../case/ToolPane/fixtures";
import styles from "./Playground.stories.module.css";

const meta = {
  title: "画面/コードを動かす画面",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const FILES: TreeNode[] = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "src/server.js", label: "server.js" },
      { id: "src/callback.js", label: "callback.js" },
    ],
  },
  { id: "package.json", label: "package.json" },
];

const OPEN_FILES: EditorFile[] = [
  { id: "src/server.js", label: "server.js" },
  { id: "src/callback.js", label: "callback.js" },
];

const findNode = (nodes: readonly TreeNode[], id: string): TreeNode | undefined => {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = node.children && findNode(node.children, id);
    if (found) return found;
  }
  return undefined;
};

const removeNode = (nodes: readonly TreeNode[], id: string): TreeNode[] =>
  nodes
    .filter((node) => node.id !== id)
    .map((node) => (node.children ? { ...node, children: removeNode(node.children, id) } : node));

/**
 * ファイルのツリー、エディタ、端末、プレビュー、HTTP の流れ、コンソールを、間を空けずに並べた画面。幅 48rem 未満では、領域を縦に積む。
 * 領域の角を丸めず、1px の間から地の色を見せて仕切る。列の高さがそろわない所には地が見える。
 */
function Playground({
  exchanges,
  consoleEntries,
}: {
  exchanges: readonly HttpExchange[];
  consoleEntries: readonly ConsoleEntry[];
}) {
  const [files, setFiles] = useState<readonly TreeNode[]>(FILES);
  const [fileId, setFileId] = useState<string | undefined>("src/server.js");
  const [deletingId, setDeletingId] = useState<string | undefined>(undefined);
  const deleting = deletingId === undefined ? undefined : findNode(files, deletingId);
  const openFiles = OPEN_FILES.filter((file) => findNode(files, file.id) !== undefined);
  const [exchangeId, setExchangeId] = useState(exchanges.at(-1)?.id);
  const exchange = exchanges.find((e) => e.id === exchangeId);
  return (
    <div className={styles["page"]}>
      <header className={styles["header"]}>
        <div className={styles["headerInner"]}>
          <h1 className={styles["title"]}>認可コードを受け取る</h1>
        </div>
      </header>
      <main className={styles["main"]}>
        {/* 左の 2 列は、右の列の高さに伸びず、自分の中身の高さで止める。伸ばすと、エディタが伸びて端末が最初の画面の外へ出る */}
        <div className={styles["left"]}>
          <div className={styles["files"]}>
            <FileTree
              defaultExpandedIds={["src"]}
              items={files}
              onCreate={(name) => ({ id: name })}
              onCreateDirectory={(name) => ({ id: name })}
              onDelete={setDeletingId}
              onRename={(id) => ({ id })}
              onSelect={setFileId}
              selectedId={fileId}
            />
            <ConfirmDialog
              confirmLabel="削除する"
              isOpen={deleting !== undefined}
              onCancel={() => setDeletingId(undefined)}
              onConfirm={() => {
                if (deletingId === undefined) return;
                setFiles(removeNode(files, deletingId));
                if (fileId === deletingId) setFileId(undefined);
                setDeletingId(undefined);
              }}
              title={`${deleting?.label ?? ""} を削除する`}
            >
              {deleting?.children
                ? `${deleting.label} と、中のファイルを全て削除する。`
                : `${deletingId} を削除する。`}
              削除したファイルは戻せない。
            </ConfirmDialog>
          </div>
          <div className={styles["column"]}>
            <EditorFrame
              files={openFiles}
              onSelect={setFileId}
              selectedId={fileId}
              bodyTestId="playground-code-editor"
              tabsTestId="playground-code-file-tabs"
              status={
                <>
                  <span>JavaScript</span>
                  <span>UTF-8 · 行 4、列 12</span>
                </>
              }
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
            <TerminalFrame>
              {(theme) => <DummyEngine label="端末の出力" lines={TERMINAL_LINES} theme={theme} />}
            </TerminalFrame>
          </div>
        </div>
        <div className={styles["column"]}>
          <PreviewFrame
            onNavigate={() => {}}
            onOpenTab={() => {}}
            onReload={() => {}}
            openTabDescription="このブラウザの別のタブでだけ開けます"
            testIds={{
              reload: "playground-code-reload",
              url: "playground-code-url",
              openTab: "playground-code-open-tab",
              frame: "playground-code-preview",
            }}
            url="localhost:3000/"
          >
            <DummyPreview />
          </PreviewFrame>
          <HttpExchangeList
            actors={ACTORS}
            exchanges={exchanges}
            onSelect={setExchangeId}
            selectedId={exchangeId}
          />
          <HttpExchangeDetail actors={ACTORS} exchange={exchange} />
          <div className={styles["console"]}>
            <ConsoleEntryList
              entries={consoleEntries}
              testIds={{
                levels: "playground-code-console-levels",
                body: "playground-code-console",
              }}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export const Default: Story = {
  name: "コードを動かす画面",
  parameters: { screens: { screenId: "playground-code", stateId: "ready" } },
  render: () => <Playground consoleEntries={ENTRIES} exchanges={EXCHANGES} />,
};

export const LongData: Story = {
  name: "長い URL とヘッダ",
  parameters: { screens: { screenId: "playground-code", stateId: "ready" } },
  render: () => (
    <Playground
      consoleEntries={[...ENTRIES, LONG_ENTRY]}
      exchanges={[...EXCHANGES, LONG_EXCHANGE]}
    />
  ),
};
