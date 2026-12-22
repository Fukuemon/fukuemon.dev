import type { Meta, StoryObj } from "@storybook/react-vite";

import { FileIcon } from "./FileIcon";
import styles from "./FileIcon.stories.module.css";

const meta = {
  title: "コンポーネント/Base/FileIcon",
  component: FileIcon,
  args: { kind: "file", name: "main.ts" },
} satisfies Meta<typeof FileIcon>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Code: Story = { name: "コード", args: { name: "main.ts" } };
export const Document: Story = { name: "文書", args: { name: "README.md" } };
export const Data: Story = { name: "データ", args: { name: "package.json" } };
export const Other: Story = { name: "そのほか", args: { name: "LICENSE" } };
export const Directory: Story = { name: "ディレクトリ", args: { kind: "directory" } };
export const DirectoryOpen: Story = {
  name: "開いたディレクトリ",
  args: { kind: "directory", isOpen: true },
};

export const All: Story = {
  name: "一覧",
  render: () => (
    <ul className={styles["list"]}>
      {(
        [
          ["directory", "", false],
          ["directory", "", true],
          ["file", "main.ts", false],
          ["file", "README.md", false],
          ["file", "package.json", false],
          ["file", "LICENSE", false],
        ] satisfies ["directory" | "file", string, boolean][]
      ).map(([kind, name, isOpen]) => (
        <li className={styles["item"]} key={`${kind}-${name}-${isOpen}`}>
          <FileIcon isOpen={isOpen === true} kind={kind} name={name} />
          {name === "" ? (isOpen ? "開いたディレクトリ" : "ディレクトリ") : name}
        </li>
      ))}
    </ul>
  ),
};
