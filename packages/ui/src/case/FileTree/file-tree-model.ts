import type { TreeNode } from "../../base/TreeView/TreeView";

/** 呼ぶ側の移す操作の Promise が失敗したときの理由。 */
export const MOVE_REJECTED_MESSAGE = "移せませんでした。もう一度試してください。";

/** 移す先を選ぶダイアログの木で、根を表す項目の id。項目のパスと重ならない。 */
export const ROOT_ID = "\0root";

/** `find` が返す項目とその親。最上位の項目の parent は undefined になる。 */
export type Found = { node: TreeNode; parent: TreeNode | undefined };

/** id の項目を木から深さ優先で探す。無いときは undefined を返す。 */
export const find = (
  nodes: readonly TreeNode[],
  id: string,
  parent?: TreeNode,
): Found | undefined => {
  for (const node of nodes) {
    if (node.id === id) return { node, parent };
    const found = node.children && find(node.children, id, node);
    if (found) return found;
  }
  return undefined;
};

/** 名前の誤りの理由。誤りが無ければ undefined を返す。siblings は、同じディレクトリのほかの項目の名前である。 */
export const problemOf = (name: string, siblings: readonly string[]): string | undefined => {
  if (name === "") return "名前を入れてください。";
  if (name.includes("/")) return "名前に / は使えません。";
  if (name === "." || name === "..") return ". と .. は名前に使えません。";
  if (siblings.includes(name)) return `${name} は、この場所に既にあります。`;
  return undefined;
};

/** id が base 自身か、base の下の項目かを返す。id は `/` で区切ったパスである。 */
export const isWithin = (id: string, base: string) => id === base || id.startsWith(`${base}/`);

/** 移動先の候補として、canMoveInto が true のディレクトリだけの木を返す。false のディレクトリは、その下も含めない。 */
export const directoriesOf = (
  nodes: readonly TreeNode[],
  canMoveInto: (id: string) => boolean,
): TreeNode[] =>
  nodes
    .filter((node) => node.children !== undefined && canMoveInto(node.id))
    .map((node) => ({
      id: node.id,
      label: node.label,
      children: directoriesOf(node.children ?? [], canMoveInto),
    }));

/** ディレクトリの id と、その祖先の id。 */
export const ancestorIds = (id: string | undefined): string[] => {
  if (id === undefined) return [];
  const parts = id.split("/");
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
};

/**
 * 項目を移す先の誤りの理由。いまの親へ移すときと、移す項目か移す先のディレクトリが木に無いとき（その間に消えたとき）は、何もしないので null を返す。誤りが無ければ undefined を返す。
 * ディレクトリの id は、作業ディレクトリからのパスで、子の id は親の id で始まる。
 */
export const moveProblemOf = (
  items: readonly TreeNode[],
  id: string,
  parentId: string | undefined,
): string | null | undefined => {
  const found = find(items, id);
  // constraint: ディレクトリを自分の行へ落としたときは、少し動かしただけの誤ったドラッグとみなす
  if (!found || found.parent?.id === parentId || parentId === id) return null;
  if (parentId !== undefined && isWithin(parentId, id))
    return "ディレクトリを、自分の中へは移せません。";
  const target = parentId === undefined ? undefined : find(items, parentId)?.node;
  if (parentId !== undefined && target?.children === undefined) return null;
  const siblings = target?.children ?? items;
  if (siblings.some((node) => node.label === found.node.label)) {
    const path = parentId === undefined ? found.node.label : `${parentId}/${found.node.label}`;
    return `${path} は既にあります。別の名前にしてください。`;
  }
  return undefined;
};
