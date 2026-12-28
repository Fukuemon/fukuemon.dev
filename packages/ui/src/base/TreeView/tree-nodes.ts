import type { TreeEditor, TreeNode } from "./TreeView";

/** 木の中で見えている項目の 1 つ。level は 1 から数え、setSize と posInSet は同じ親の中の数と位置（1 から）である。 */
export type VisibleNode = {
  node: TreeNode;
  level: number;
  parentId: string | undefined;
  setSize: number;
  posInSet: number;
};

/** 開いている枝をたどり、見える項目を上から順に並べて返す。閉じた枝の子は含めない。 */
export const flatten = (
  nodes: readonly TreeNode[],
  expanded: ReadonlySet<string>,
  level = 1,
  parentId?: string,
): VisibleNode[] =>
  nodes.flatMap((node, index) => [
    { node, level, parentId, setSize: nodes.length, posInSet: index + 1 },
    ...(node.children && expanded.has(node.id)
      ? flatten(node.children, expanded, level + 1, node.id)
      : []),
  ]);

/** id の項目の祖先の枝の id を、根から順に返す。id が木に無いときは undefined を返す。 */
export const ancestorsOf = (nodes: readonly TreeNode[], id: string): string[] | undefined => {
  for (const node of nodes) {
    if (node.id === id) return [];
    const below = node.children && ancestorsOf(node.children, id);
    if (below) return [node.id, ...below];
  }
  return undefined;
};

/** 欄を描くために開いておく枝。rename はその項目の祖先、insert は親とその祖先である。 */
export const branchesToOpen = (
  nodes: readonly TreeNode[],
  editor: TreeEditor | undefined,
): string[] => {
  if (editor === undefined) return [];
  const target = editor.kind === "rename" ? editor.id : editor.parentId;
  if (target === undefined) return [];
  const ancestors = ancestorsOf(nodes, target) ?? [];
  return editor.kind === "rename" ? ancestors : [...ancestors, target];
};

/**
 * タイプアヘッドで移る項目の id。同じ文字だけを繰り返したときは、その文字で始まる項目を、index の次から順に巡る。
 * 見つからないときは undefined を返す。
 */
export const findTypeAheadMatch = (
  visible: readonly VisibleNode[],
  typed: string,
  index: number,
): string | undefined => {
  const isRepeat = [...typed].every((c) => c === typed[0]);
  const query = isRepeat ? typed.slice(0, 1) : typed;
  const start = isRepeat ? index + 1 : index;
  const ordered = [...visible.slice(start), ...visible.slice(0, start)];
  return ordered.find((v) => v.node.label.toLowerCase().startsWith(query))?.node.id;
};
