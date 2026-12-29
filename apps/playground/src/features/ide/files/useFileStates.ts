import type { FileEntry, NodeRuntime } from "@fukuemon/node-runtime";
import type { FileTreeState } from "@fukuemon/ui";
import { useEffect, useMemo, useState } from "react";

import { fileStates } from "../state/file-marks.logic";
import { watchContents } from "./content-watch.adapter";

type Contents = { files: NodeRuntime["files"] | undefined; map: ReadonlyMap<string, string> };

const EMPTY: ReadonlyMap<string, string> = new Map();
const NO_STATES: ReadonlyMap<string, FileTreeState> = new Map();

const withContent = (
  current: Contents,
  files: NodeRuntime["files"],
  path: string,
  text: string | undefined,
): Contents => {
  const map = new Map(current.files === files ? current.map : EMPTY);
  if (text === undefined) map.delete(path);
  else map.set(path, text);
  return { files, map };
};

/** 元のコードにあるファイルの今の中身。files が替わると、読み直すまで空にする。 */
function useBaseContents(
  files: NodeRuntime["files"] | undefined,
  base: Readonly<Record<string, string>>,
): ReadonlyMap<string, string> {
  const [contents, setContents] = useState<Contents>({ files, map: EMPTY });
  useEffect(
    () =>
      files &&
      watchContents(files, base, (path, text) =>
        setContents((current) => withContent(current, files, path, text)),
      ),
    [files, base],
  );
  return contents.files === files ? contents.map : EMPTY;
}

/**
 * 一覧の項目の印。元のコードにあるファイルの中身を読み、変更の通知と一覧の変化で読み直す。
 * files が無い間（実行環境の起動の前と、起動の失敗）は、印を返さない。
 */
export function useFileStates({
  files,
  base,
  entries,
  unsaved,
  unsavable,
}: {
  files: NodeRuntime["files"] | undefined;
  base: Readonly<Record<string, string>>;
  entries: readonly FileEntry[];
  unsaved: ReadonlySet<string>;
  unsavable?: ReadonlySet<string> | undefined;
}): ReadonlyMap<string, FileTreeState> {
  const contents = useBaseContents(files, base);
  return useMemo(
    () => (files ? fileStates(base, entries, contents, unsaved, unsavable) : NO_STATES),
    [files, base, entries, contents, unsaved, unsavable],
  );
}
