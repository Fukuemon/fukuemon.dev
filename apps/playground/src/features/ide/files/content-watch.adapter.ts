import type { NodeRuntime } from "@fukuemon/node-runtime";

import { pathsToRead } from "../state/file-marks.logic";
import { isWithin } from "../state/tree.logic";

/** 通知が続くときに、読み直しをまとめる時間（ms）。 */
export const READ_DELAY_MS = 150;

/**
 * 元のコードにあるファイルを読み、変更の通知と一覧の変化で読み直す。読めなかったファイルは undefined で知らせる。
 *
 * @param files - 読む先のファイル操作
 * @param base - 元のコード
 * @param onRead - 読んだパスと中身を受け取る。後から頼んだ読み込みの結果だけを渡す
 * @returns 監視を止める関数。止めた後は onRead を呼ばない
 */
export function watchContents(
  files: NodeRuntime["files"],
  base: Readonly<Record<string, string>>,
  onRead: (path: string, text: string | undefined) => void,
): () => void {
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
      if (!stopped && latest.get(path) === request) onRead(path, text);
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
}
