import type { ManualSaveResult } from "../../../../shared/lib/manual-save";
import { withTimeout } from "../launch/with-timeout.adapter";
import type { SessionState } from "../session-state.logic";
import { READ_TIMEOUT_MS } from "./save-watch.adapter";

/** 待っている保存を今すぐ実行し、終わるまで待って結末を返す。ファイルの書き込みが READ_TIMEOUT_MS で終わらないときは、今の中身を保存して failed を返す。 */
export async function saveManually(
  state: SessionState,
  canSave: boolean,
): Promise<ManualSaveResult> {
  if (!canSave) return "unavailable";
  const { recordSaver } = state;
  // constraint: 終わらないファイル操作があっても、結末を返す
  const written = await withTimeout(recordSaver.writesSettled(), READ_TIMEOUT_MS).then(
    () => true,
    () => false,
  );
  const count = recordSaver.changeCount();
  const instance = state.current;
  await instance.saveNow();
  // constraint: 記事の枠では、読み込みの途中に起動すると監視が替わり、前の読み込みは捨てられる
  if (!recordSaver.isSavedUpTo(count)) await state.current.saveNow();
  await recordSaver.settled();
  if (recordSaver.conflicted.getSnapshot()) return "conflict";
  if (recordSaver.overLimit.getSnapshot()) return "over-limit";
  if (!written || recordSaver.saveFailed.getSnapshot()) return "failed";
  // constraint: 操作していない実行環境は、保存するものが無い
  if (!state.current.touched) return "saved";
  return recordSaver.isSavedUpTo(count) ? "saved" : "failed";
}
