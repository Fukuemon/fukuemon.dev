import type { FileEntry, NodeRuntime } from "@fukuemon/node-runtime";

import { createStore } from "../../shared/store/store";
import { type DraftEdit, sameFileTree } from "./draft-table.logic";

/** 書き込み先として切り替える、ツリー用とエディタ用のファイル操作の組。 */
export type WorkspaceFilesTarget = {
  files: NodeRuntime["files"];
  editorFiles: NodeRuntime["files"];
};

/**
 * エディタとツリーに渡す、参照が変わらないファイル操作。
 * 起動の前後で switchTo により書き込み先（表か実行環境）を切り替える。
 */
export type WorkspaceFiles = {
  files: NodeRuntime["files"];
  editorFiles: NodeRuntime["files"];
  /** 書き込み先を切り替える。await を挟まず同期的に tree と changes の購読先を替える。 */
  switchTo: (next: WorkspaceFilesTarget) => void;
  /** 書き込みの記録を始める。返す関数を呼ぶと記録を止め、その間の操作の一覧を返す。 */
  recordEdits: () => () => DraftEdit[];
};

/**
 * エディタとツリーに渡す、替わらないファイル操作を作る。
 * 同じファイルへの書き込みは前の書き込みが終わってから次を実行し、古い書き込みが新しい中身を上書きするのを防ぐ。
 */
export function createWorkspaceFiles(initial: WorkspaceFilesTarget): WorkspaceFiles {
  let target = initial;
  const tree = createStore<readonly FileEntry[]>(initial.files.tree.getSnapshot());
  const listeners = new Set<(paths: readonly string[]) => void>();
  const writeQueues = new Map<string, Promise<void>>();
  const recorders = new Set<DraftEdit[]>();

  let unsubTree: () => void = () => undefined;
  let unsubChanges: () => void = () => undefined;

  const bindTarget = (next: WorkspaceFilesTarget) => {
    unsubTree();
    unsubChanges();
    target = next;
    const currentTree = next.files.tree.getSnapshot();
    if (!sameFileTree(currentTree, tree.getSnapshot())) tree.set(currentTree);
    unsubTree = next.files.tree.subscribe(() => {
      const updated = next.files.tree.getSnapshot();
      if (!sameFileTree(updated, tree.getSnapshot())) tree.set(updated);
    });
    unsubChanges = next.files.changes.subscribe((paths) => {
      for (const listener of listeners) listener(paths);
    });
  };
  bindTarget(initial);

  const record = (edit: DraftEdit) => {
    for (const log of recorders) log.push(edit);
  };

  /** 同じパスの書き込みを直列に並べる。前の書き込みが失敗しても次の書き込みを止めない。 */
  const enqueueWrite = (path: string, run: () => Promise<void>): Promise<void> => {
    const previous = writeQueues.get(path);
    const current = previous ? previous.catch(() => undefined).then(run) : run();
    const tail = current.catch(() => undefined);
    writeQueues.set(path, tail);
    void tail.finally(() => {
      if (writeQueues.get(path) === tail) writeQueues.delete(path);
    });
    return current;
  };

  const makeApi = (kind: "files" | "editorFiles"): NodeRuntime["files"] => ({
    tree,
    changes: {
      subscribe: (onChange) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
    },
    exists: (path) => target[kind].exists(path),
    read: (path) => target[kind].read(path),
    readAll: (options) => target[kind].readAll(options),
    write: (path, contents) => {
      record({ kind: "write", path, contents });
      return enqueueWrite(path, () => target[kind].write(path, contents));
    },
    createDirectory: (path) => {
      record({ kind: "create-directory", path });
      return target[kind].createDirectory(path);
    },
    rename: (from, to) => {
      record({ kind: "rename", from, to });
      return target[kind].rename(from, to);
    },
    remove: (path) => {
      record({ kind: "remove", path });
      return target[kind].remove(path);
    },
  });

  return {
    files: makeApi("files"),
    editorFiles: makeApi("editorFiles"),
    switchTo: bindTarget,
    recordEdits: () => {
      const log: DraftEdit[] = [];
      recorders.add(log);
      return () => {
        recorders.delete(log);
        return log;
      };
    },
  };
}
