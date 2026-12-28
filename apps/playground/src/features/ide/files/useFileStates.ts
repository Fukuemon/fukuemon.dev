import type { FileEntry, NodeRuntime } from "@fukuemon/node-runtime";
import { useEffect, useMemo, useState } from "react";

import { type FileState, fileStates, pathsToRead } from "../state/file-marks.logic";
import { isWithin } from "../state/tree.logic";

/** 通知が続くときに、読み直しをまとめる時間（ms）。 */
export const READ_DELAY_MS = 150;

type Contents = { files: NodeRuntime["files"] | undefined; map: ReadonlyMap<string, string> };

const EMPTY: ReadonlyMap<string, string> = new Map();
const NO_STATES: ReadonlyMap<string, FileState> = new Map();

/**
 * 一覧の項目の印。元のコードにあるファイルの中身を読み、変更の通知と一覧の変化で読み直す。
 * files が無い間（実行環境の起動の前と、起動の失敗）は、印を返さない。
 */
export function useFileStates({
  files,
  base,
  entries,
  unsaved,
}: {
  files: NodeRuntime["files"] | undefined;
  base: Readonly<Record<string, string>>;
  entries: readonly FileEntry[];
  unsaved: ReadonlySet<string>;
}): ReadonlyMap<string, FileState> {
  const [contents, setContents] = useState<Contents>({ files, map: EMPTY });

  useEffect(() => {
    if (!files) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pending = new Set<string>();
    // constraint: 後から頼んだ読み込みの結果だけを使う。古い読み込みが後に終わって、新しい中身を戻さないためである
    const latest = new Map<string, number>();
    let requested = 0;
    const read = (path: string) => {
      const request = ++requested;
      latest.set(path, request);
      const apply = (text: string | undefined) => {
        if (stopped || latest.get(path) !== request) return;
        setContents((current) => {
          const map = new Map(current.files === files ? current.map : EMPTY);
          if (text === undefined) map.delete(path);
          else map.set(path, text);
          return { files, map };
        });
      };
      // constraint: 読めないファイル（直前に消えた等）は、印を付けずに次の通知を待つ
      files.read(path).then(apply, () => apply(undefined));
    };
    const flush = () => {
      timer = undefined;
      for (const path of pathsToRead(base, files.tree.getSnapshot())) {
        if (pending.has("") || [...pending].some((target) => isWithin(path, target))) read(path);
      }
      pending.clear();
    };
    const schedule = (paths: readonly string[]) => {
      for (const path of paths) pending.add(path);
      timer ??= setTimeout(flush, READ_DELAY_MS);
    };
    const unsubscribeChanges = files.changes.subscribe(schedule);
    // constraint: 名前の変更と移動の通知は、ディレクトリのパスだけのことがあるので、一覧が変わったら全部を読み直す
    const unsubscribeTree = files.tree.subscribe(() => schedule([""]));
    pending.add("");
    flush();
    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribeChanges();
      unsubscribeTree();
    };
  }, [files, base]);

  const map = contents.files === files ? contents.map : EMPTY;
  return useMemo(
    () => (files ? fileStates(base, entries, map, unsaved) : NO_STATES),
    [files, base, entries, map, unsaved],
  );
}
