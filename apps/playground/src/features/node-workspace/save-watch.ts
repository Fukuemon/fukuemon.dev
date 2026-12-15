import { type NodeRuntime, ReadLimitError } from "@fukuemon/node-runtime";

import type { SaveRead } from "./record-saver";
import { SAVE_READ, filesForRestart, isExcludedFromSave } from "./save-rules";
import type { Instance, SessionState } from "./session-state";
import { withTimeout } from "./with-timeout";

/** 変更の通知を受けてから、作業ディレクトリを読むまでの時間（ms）。待つ間に来た通知は、1 回の保存にまとめる。 */
export const SAVE_DELAY_MS = 500;

/** 変更の通知が続くときに、最初の通知から保存までを待つ上限（ms）。 */
export const SAVE_MAX_DELAY_MS = 2_000;

/** 保存のためと起動し直すときに、作業ディレクトリを読み終えるのを待つ上限（ms）。 */
export const READ_TIMEOUT_MS = 5_000;

/** 保存のために作業ディレクトリを読む。読めなかったときは undefined を返す。 */
const readForSave = async (runtime: NodeRuntime): Promise<SaveRead | undefined> => {
  try {
    // 読み込みが終わらないと、次の保存が始まらないので、上限で諦める
    const entries = await withTimeout(runtime.files.readAll(SAVE_READ), READ_TIMEOUT_MS);
    return { kind: "read", entries };
  } catch (error) {
    if (error instanceof ReadLimitError) return { kind: "over-limit" };
    console.error("保存のために作業ディレクトリを読めない", error);
    return undefined;
  }
};

/**
 * 変更の通知を受けて作業ディレクトリを読み、保存する。返す stop で止める。saveNow のときは、通知を待たずに 1 回読む。
 * 止めた後（起動し直す途中）に終わった読み込みは捨てる。起動し直す前に読んだファイルや、戻した初期の状態を、古い中身で書き換えないためである。
 */
export const watchForSave = (
  state: SessionState,
  instance: Instance,
  runtime: NodeRuntime,
  { saveNow = false }: { saveNow?: boolean } = {},
) => {
  const { recordSaver } = state;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstChange: number | undefined;
  let reading = false;
  let again = false;
  // 結果を使う読み込みは 1 本ずつにする。古い読み込みが後に終わって、古い中身で保存し直さないためである。上限で諦めた読み込みは止まらずに動くが、結果は捨てる
  const save = async () => {
    timer = undefined;
    firstChange = undefined;
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    try {
      do {
        again = false;
        const readAt = recordSaver.changeCount();
        const read = await readForSave(runtime);
        if (read && !stopped) {
          // 起動し直すときに読めなかったら、この結果で起動する。保存しないディレクトリは読んでいないので、入らない
          if (read.kind === "read") state.lastRead = filesForRestart(read.entries);
          recordSaver.persist(read, readAt);
        } else if (!stopped) {
          recordSaver.rewriteIfUnsaved();
        }
      } while (again && !stopped);
    } finally {
      reading = false;
    }
  };
  // 書き込みが続いても、最初の通知から SAVE_MAX_DELAY_MS のうちに保存する
  const schedule = () => {
    if (stopped || !instance.touched) return;
    const at = Date.now();
    firstChange ??= at;
    clearTimeout(timer);
    const wait = Math.min(SAVE_DELAY_MS, firstChange + SAVE_MAX_DELAY_MS - at);
    timer = setTimeout(() => void save(), Math.max(0, wait));
  };
  const unsubscribe = runtime.files.changes.subscribe((paths) => {
    if (!instance.touched) return;
    if (paths.every(isExcludedFromSave)) {
      recordSaver.rewriteIfUnsaved();
      return;
    }
    // 再訪では操作の前から保存するが、npm install が書いたファイルは、訪問者の変更に数えない
    if (state.visitorActed) recordSaver.noteChange();
    schedule();
  });
  if (saveNow) void save();
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
    },
    request: schedule,
  };
};

/** instance の保存を、作業ディレクトリの変更の通知で始め、止める関数と保存を頼む関数を instance に付ける。 */
export const attachSaveWatch = (
  state: SessionState,
  instance: Instance,
  runtime: NodeRuntime,
  options?: { saveNow?: boolean },
) => {
  const watcher = watchForSave(state, instance, runtime, options);
  instance.stopSaving = watcher.stop;
  instance.requestSave = watcher.request;
  return watcher;
};
