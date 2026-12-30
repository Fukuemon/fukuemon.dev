import type { NodeRuntime } from "@fukuemon/node-runtime";

import { type DraftTable, diffDraftTables, isDraftDiffEmpty } from "./draft-table.logic";
import { withTimeout } from "../launch/with-timeout.adapter";

/** 起動途中の差を実行環境へ 1 回書き込むときの上限時間（ms）。 */
const FLUSH_WRITE_TIMEOUT_MS = 5_000;

/**
 * 起動に渡した表と今の表の差を求め、差が空になるまで実行環境へ 1 つずつ書く。
 * 差が空になった時点で await を挟まずに onSynced を呼び、保存の監視と書き込み先を同期的に切り替える。
 */
export async function flushDraftToRuntime(
  runtime: Pick<NodeRuntime["files"], "remove" | "createDirectory" | "write">,
  initialBooted: DraftTable,
  getCurrent: () => DraftTable,
  onSynced: () => void,
  { writeTimeoutMs = FLUSH_WRITE_TIMEOUT_MS }: { writeTimeoutMs?: number } = {},
): Promise<void> {
  let booted = initialBooted;
  for (;;) {
    const current = getCurrent();
    const diff = diffDraftTables(booted, current);
    if (isDraftDiffEmpty(diff)) {
      onSynced();
      return;
    }
    for (const path of diff.remove) {
      await withTimeout(runtime.remove(path), writeTimeoutMs);
    }
    for (const directory of diff.directories) {
      await withTimeout(runtime.createDirectory(directory), writeTimeoutMs);
    }
    for (const { path, contents } of diff.files) {
      await withTimeout(runtime.write(path, contents), writeTimeoutMs);
    }
    booted = current;
  }
}
