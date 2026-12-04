import { useSyncExternalStore } from "react";

import { useRuntime, useSelection } from "./context";
import { shownFiles } from "./selection";

const noTree = { subscribe: () => () => undefined, getSnapshot: () => undefined };

/** タブに並べるファイルと、エディタに出すファイル。エディタとステータスバーが同じファイルを見るよう、ここで決める。 */
export function useShownFiles() {
  const { runtime } = useRuntime();
  const { selection } = useSelection();
  const tree = runtime?.files.tree ?? noTree;
  const entries = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
  return shownFiles(selection, entries);
}
