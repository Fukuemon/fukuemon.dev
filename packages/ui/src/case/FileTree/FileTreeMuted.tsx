import type { TreeNode } from "../../base/TreeView/TreeView";
import styles from "./FileTree.module.css";

/** ids の項目の名前を、薄い色の content にする。子は、それぞれの id で決める。 */
export const withMuted = (
  nodes: readonly TreeNode[],
  ids: readonly string[] | undefined,
): readonly TreeNode[] =>
  ids === undefined
    ? nodes
    : nodes.map((node) => ({
        ...node,
        ...(ids.includes(node.id) && {
          content: <span className={styles["muted"]}>{node.label}</span>,
        }),
        children: node.children && withMuted(node.children, ids),
      }));
