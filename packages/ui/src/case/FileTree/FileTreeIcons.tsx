import { FileIcon } from "../../base/FileIcon/FileIcon";
import type { TreeNode } from "../../base/TreeView/TreeView";
import { ROOT_ID } from "./file-tree-model";

/** 項目に、icon が無ければファイルの種類の印を足した木を返す。 */
export const withIcons = (nodes: readonly TreeNode[]): TreeNode[] =>
  nodes.map((node) => ({
    ...node,
    icon:
      node.icon ??
      ((isOpen) => (
        <FileIcon isOpen={isOpen} kind={node.children ? "directory" : "file"} name={node.label} />
      )),
    children: node.children && withIcons(node.children),
  }));

/** ダイアログの木の根の行。閉じないよう、子を持たせず、ディレクトリと同じ段に置く。 */
export const ROOT_NODE: TreeNode = {
  id: ROOT_ID,
  label: "プロジェクトのルート",
  icon: (isOpen) => <FileIcon isOpen={isOpen} kind="directory" name="" />,
};
