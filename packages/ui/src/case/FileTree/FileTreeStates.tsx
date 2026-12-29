import type { TreeNode } from "../../base/TreeView/TreeView";
import styles from "./FileTree.module.css";
import type { FileTreeState } from "./FileTree";

const CHANGES = {
  add: { symbol: "+", name: "新しいファイル", className: "add" },
  change: { symbol: "~", name: "変更あり", className: "change" },
  inner: { symbol: "•", name: "中に変更あり", className: "change" },
} as const;

/** 印の記号は読み上げから外し、意味を「、」で区切った文字で名前に足す。 */
function Mark({ state }: { state: FileTreeState }) {
  const change = state.change && CHANGES[state.change];
  return (
    <>
      {state.unsaved && (
        <>
          <span className={styles["srOnly"]}>、未保存</span>
          <span aria-hidden="true" className={styles["unsaved"]} />
        </>
      )}
      {change && (
        <>
          <span className={styles["srOnly"]}>、{change.name}</span>
          <span aria-hidden="true" className={styles[change.className]}>
            {change.symbol}
          </span>
        </>
      )}
    </>
  );
}

/** 項目の印を木に足す。ディレクトリの印は、閉じている間だけ出る欄に入れる。 */
export const withStates = (
  nodes: readonly TreeNode[],
  states: ReadonlyMap<string, FileTreeState> | undefined,
): TreeNode[] =>
  nodes.map((node) => {
    const state = states?.get(node.id);
    const mark = state && <Mark state={state} />;
    return {
      ...node,
      ...(mark && (node.children ? { closedMark: mark } : { mark })),
      children: node.children && withStates(node.children, states),
    };
  });
