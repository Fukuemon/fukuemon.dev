import type { NodeRuntime } from "@fukuemon/node-runtime";
import type { FileTreeResult } from "@fukuemon/ui";
import { useRef, useState } from "react";

import type { SelectionValue } from "../state/useRuntimeContext";
import {
  canMoveInto,
  childPath,
  nameErrorInRuntime,
  nameOf,
  renamedPath,
} from "../state/tree.logic";
import {
  fileResetCount,
  isStructuralEditRefusedError,
} from "../session/save/workspace-files.adapter";
import { visitorDiscardCount } from "../session/save/visitor-files.adapter";

type EntryKind = "file" | "directory";

/** 操作を呼ぶ直前に呼ぶ。返す関数は、呼んだ後に操作が捨てられたときに true を返す。token は、捨てた回数を数え始める時点の fileResetCount である。 */
const watchDiscard = (files: NodeRuntime["files"], token = fileResetCount(files)) => {
  const discards = visitorDiscardCount(files);
  return () => fileResetCount(files) !== token || visitorDiscardCount(files) !== discards;
};

/**
 * ファイルのツリーの作成、名前の変更、移動、削除を実行環境に渡し、削除の確認のダイアログと、失敗の知らせの状態を持つ。
 * 名前は、ツリーの一覧と実行環境のファイルシステムで確かめてから操作する。使えない名前のときは、操作せずに理由を返し、FileTree が欄の下に出す。
 * files が無い（実行環境を起動できなかった）ときは、操作の関数を返さない。
 */
export function useFileOperations({
  files,
  kinds,
  dispatch,
  onStart,
}: {
  files: NodeRuntime["files"] | undefined;
  kinds: ReadonlyMap<string, EntryKind>;
  dispatch: SelectionValue["dispatch"];
  /** ファイルを変える操作を始めるたびに呼ぶ。 */
  onStart?: (() => void) | undefined;
}) {
  const [removing, setRemoving] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [failureCount, setFailureCount] = useState(0);
  const nextFailure = useRef(0);

  const start = () => {
    setFailure(undefined);
    onStart?.();
  };

  const run = (operation: () => Promise<void>) => {
    start();
    operation().catch((error: unknown) => {
      nextFailure.current += 1;
      setFailure(error instanceof Error ? error.message : String(error));
      setFailureCount(nextFailure.current);
    });
  };

  /**
   * 名前を確かめてから、新しいパスへの操作を実行し、新しいパスを返す。保存は待たずにパスを返す。FileTree は、そのパスの項目が木に出たらフォーカスを移す。
   * 確かめている間に初期の状態へ戻したときは、何もせずに unchanged を返す。
   */
  const runNamed = async (
    target: NodeRuntime["files"],
    name: string,
    path: string,
    unchanged: string,
    operation: (token: number) => Promise<void>,
  ): Promise<FileTreeResult> => {
    const token = fileResetCount(target);
    const invalid = await nameErrorInRuntime(name, path, kinds, (at) => target.exists(at));
    if (fileResetCount(target) !== token) return { id: unchanged };
    if (invalid !== undefined) return { error: invalid };
    run(() => operation(token));
    return { id: path };
  };

  const operations = files && {
    create: (name: string, parentId: string | undefined) => {
      const path = childPath(parentId, name);
      return runNamed(files, name, path, path, async (token) => {
        const discarded = watchDiscard(files, token);
        await files.write(path, "");
        if (discarded()) return;
        dispatch({ type: "select-item", path, isFile: true });
      });
    },
    createDirectory: (name: string, parentId: string | undefined) => {
      const path = childPath(parentId, name);
      return runNamed(files, name, path, path, async (token) => {
        const discarded = watchDiscard(files, token);
        await files.createDirectory(path);
        if (discarded()) return;
        dispatch({ type: "select-item", path, isFile: false });
      });
    },
    rename: (id: string, name: string): FileTreeResult | Promise<FileTreeResult> => {
      const to = renamedPath(id, name);
      if (to === id) return { id };
      return runNamed(files, name, to, id, async (token) => {
        const discarded = watchDiscard(files, token);
        await files.rename(id, to);
        if (discarded()) return;
        dispatch({ type: "renamed", from: id, to });
      });
    },
    move: async (id: string, parentId: string | undefined): Promise<FileTreeResult> => {
      if (parentId !== undefined && !canMoveInto(parentId)) return { id };
      const name = nameOf(id);
      const to = childPath(parentId, name);
      const token = fileResetCount(files);
      const invalid = await nameErrorInRuntime(name, to, kinds, (at) => files.exists(at));
      if (fileResetCount(files) !== token) return { id };
      if (invalid !== undefined) return { error: invalid };
      // constraint: FileTree が移せなかった理由を出すため、runNamed と違い移し終えるまで待ち、断り以外の失敗は reject のまま返す
      start();
      const discarded = watchDiscard(files, token);
      try {
        await files.rename(id, to);
      } catch (error) {
        if (isStructuralEditRefusedError(error)) return { error: error.message };
        throw error;
      }
      if (discarded()) return { id };
      dispatch({ type: "renamed", from: id, to });
      return { id: to };
    },
    askRemove: setRemoving,
  };

  return {
    operations,
    /** 削除を確かめているパス。ダイアログを閉じているときは undefined である。 */
    removing,
    /** 最後に失敗した操作の理由。次の操作を始めると消える。 */
    failure,
    /** 失敗した回数。同じ文の失敗が続いたときも、読み上げをやり直す合図に使う。 */
    failureCount,
    cancelRemove: () => setRemoving(undefined),
    confirmRemove: () => {
      const path = removing;
      setRemoving(undefined);
      if (path === undefined || !files) return;
      run(async () => {
        const discarded = watchDiscard(files);
        await files.remove(path);
        if (discarded()) return;
        dispatch({ type: "removed", path });
      });
    },
  };
}
