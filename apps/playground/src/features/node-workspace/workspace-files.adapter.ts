import type { FileEntry, NodeRuntime } from "@fukuemon/node-runtime";

import { createStore } from "../../shared/store/store";
import {
  type DraftEdit,
  type DraftEditTiming,
  type RecordedDraftEdit,
  editsOverlap,
  sameFileTree,
} from "./draft-table.logic";
import { PREVIOUS_EDIT_PENDING_MESSAGE, RESTART_READING_MESSAGE } from "./messages.logic";

const refusedErrors = new WeakSet<Error>();

/** 構造の操作を実行せずに断ったときの Error を作る。message は利用者に見せる文である。 */
const createStructuralEditRefusedError = (message: string): Error => {
  const error = new Error(message);
  error.name = "StructuralEditRefusedError";
  refusedErrors.add(error);
  return error;
};

/** 構造の操作を実行せずに断った Error かを返す。 */
export const isStructuralEditRefusedError = (error: unknown): error is Error =>
  error instanceof Error && refusedErrors.has(error);

/** 書き込み先として切り替える、ツリー用とエディタ用のファイル操作の組。 */
export type WorkspaceFilesTarget = {
  files: NodeRuntime["files"];
  editorFiles: NodeRuntime["files"];
};

/** 起動し直しの読み込み中に控えた操作を取り出す口。 */
type EditRecorder = {
  /** 記録を止め、重ねるべき操作を時間関係付きで呼んだ順に返す。失敗した操作は含まない。 */
  stop: () => RecordedDraftEdit[];
  /** 読み込み中に完了したか未完了の、失敗していない構造の変更（ディレクトリ作成・名前変更・削除）があるか。 */
  hasStructuralEdits: () => boolean;
  /** 未完了の構造の変更が終わるのを待つ Promise の一覧を返す。 */
  pendingStructural: () => Promise<void>[];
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
  /** 前の世代の未完了・待機中の書き込みと構造の変更を捨てて解決し、新しい世代へ切り替える。reset が真のときは初期状態への戻し回数も増やす。 */
  discardPendingWrites: (options?: { reset?: boolean }) => void;
  /** 書き込みの記録を始める。返す recorder の stop を呼ぶと記録を止め、未完了の操作とその間の操作の一覧を呼んだ順で返す。 */
  recordEdits: () => EditRecorder;
  /** 構造の操作を断り始める。返す関数でやめる。書き込みは断らない。 */
  refuseStructuralEdits: () => () => void;
};

type TrackedOperation = {
  edit: DraftEdit;
  isNewFile: boolean;
  settled: boolean;
  failed: boolean;
  settledAt: number;
  done: Promise<void>;
};

type WriteGeneration = {
  discarded: boolean;
  /** 起動し直しの読み込みの間か。真の間は構造の操作を断る。 */
  isReadingForRestart: boolean;
  writeQueues: Map<string, Promise<void>>;
  onDiscard: Set<() => void>;
  operations: TrackedOperation[];
  recorders: Set<symbol>;
};

const createGeneration = (): WriteGeneration => ({
  discarded: false,
  isReadingForRestart: false,
  writeQueues: new Map(),
  onDiscard: new Set(),
  operations: [],
  recorders: new Set(),
});

const isStructuralEdit = (edit: DraftEdit): boolean => edit.kind !== "write";

const classifyTiming = (entry: TrackedOperation, startedAt: number): DraftEditTiming => {
  if (!entry.settled) return "pending";
  return entry.settledAt > startedAt ? "during-read" : "before-read";
};

/**
 * 記録開始時点で未完了だった操作か開始後に完了した操作のうち最も古いものから末尾までを、
 * 読み込みとの時間関係（before-read / during-read / pending）付きで呼んだ順に集める。失敗した操作は除く。
 */
const collectOperations = (
  gen: WriteGeneration,
  startedAt: number,
): (RecordedDraftEdit & { done: Promise<void> })[] => {
  const result: (RecordedDraftEdit & { done: Promise<void> })[] = [];
  let active = false;
  for (const entry of gen.operations) {
    if (entry.failed) continue;
    const timing = classifyTiming(entry, startedAt);
    if (!active && timing === "before-read") continue;
    active = true;
    result.push({ edit: entry.edit, timing, done: entry.done });
  }
  return result;
};

const resetCounts = new WeakMap<NodeRuntime["files"], () => number>();

/** 指定したファイル操作で「初期の状態に戻す」により未完了の操作が破棄された回数を返す。埋め込み枠以外の操作では 0 を返す。 */
export const fileResetCount = (files: NodeRuntime["files"]): number =>
  resetCounts.get(files)?.() ?? 0;

/**
 * エディタとツリーに渡す、替わらないファイル操作を作る。
 * 同じファイルへの書き込みは前の書き込みが終わってから次を実行し、古い書き込みが新しい中身を上書きするのを防ぐ。
 */
export function createWorkspaceFiles(initial: WorkspaceFilesTarget): WorkspaceFiles {
  let target = initial;
  const tree = createStore<readonly FileEntry[]>(initial.files.tree.getSnapshot());
  const listeners = new Set<(paths: readonly string[]) => void>();
  let currentGeneration = createGeneration();
  let settleSeq = 0;
  let resets = 0;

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

  const trimSettled = (gen: WriteGeneration) => {
    if (gen.recorders.size > 0) return;
    while (gen.operations[0]?.settled) gen.operations.shift();
  };

  const trackOperation = (
    gen: WriteGeneration,
    edit: DraftEdit,
    promise: Promise<void>,
    isNewFile = false,
  ) => {
    const entry: TrackedOperation = {
      edit,
      isNewFile,
      settled: false,
      failed: false,
      settledAt: 0,
      done: Promise.resolve(),
    };
    entry.done = promise.then(
      () => {
        if (gen.discarded) return;
        entry.settled = true;
        entry.settledAt = ++settleSeq;
        trimSettled(gen);
      },
      () => {
        if (gen.discarded) return;
        entry.failed = true;
        entry.settled = true;
        entry.settledAt = ++settleSeq;
        trimSettled(gen);
      },
    );
    gen.operations.push(entry);
  };

  /** 操作の Promise を世代に結び付け、世代の破棄時に 1 回だけ解決して監視を外し、後から元の Promise が失敗しても未処理の拒否にしない。 */
  const guardOperation = (gen: WriteGeneration, run: () => Promise<void>): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (complete: () => void) => {
        if (settled) return;
        settled = true;
        gen.onDiscard.delete(onDiscard);
        complete();
      };
      const onDiscard = () => finish(resolve);
      gen.onDiscard.add(onDiscard);

      let raw: Promise<void>;
      try {
        raw = run();
      } catch (error) {
        finish(() => reject(error));
        return;
      }
      void raw.then(
        () => finish(resolve),
        (error: unknown) => finish(() => reject(error)),
      );
    });

  /** 同じパスの書き込みを世代ごとの列に直列に並べる。前の書き込みが失敗しても次を止めず、捨てられた世代は新しい書き込み先へ流さない。 */
  const enqueueWrite = (
    gen: WriteGeneration,
    path: string,
    run: () => Promise<void>,
  ): Promise<void> => {
    const execute = (): Promise<void> => {
      if (gen.discarded) return Promise.resolve();
      try {
        return run();
      } catch (error) {
        return Promise.reject(error);
      }
    };
    return guardOperation(gen, () => {
      const previous = gen.writeQueues.get(path);
      const current = previous ? previous.catch(() => undefined).then(execute) : execute();
      const tail = current.catch(() => undefined);
      gen.writeQueues.set(path, tail);
      void tail.finally(() => {
        if (gen.writeQueues.get(path) === tail) gen.writeQueues.delete(path);
      });
      return current;
    });
  };

  /** 読み取りや確認の間に世代が変わったら、古い結果を捨てて現在の書き込み先でやり直す。 */
  const readLatest = async <T>(
    kind: "files" | "editorFiles",
    operation: (files: NodeRuntime["files"]) => Promise<T>,
  ): Promise<T> => {
    type Outcome = { kind: "value"; value: T } | { kind: "discarded" };
    for (;;) {
      const gen = currentGeneration;
      let onDiscard: (() => void) | undefined;
      const discarded = new Promise<Outcome>((resolve) => {
        onDiscard = () => resolve({ kind: "discarded" });
        gen.onDiscard.add(onDiscard);
      });
      let outcome: Outcome;
      try {
        outcome = await Promise.race([
          operation(target[kind]).then(
            (value): Outcome => ({ kind: "value", value }),
            (error: unknown): Outcome => {
              if (currentGeneration !== gen) return { kind: "discarded" };
              throw error;
            },
          ),
          discarded,
        ]);
      } finally {
        if (onDiscard) gen.onDiscard.delete(onDiscard);
      }
      if (outcome.kind === "value" && currentGeneration === gen) return outcome.value;
    }
  };

  const refusalOf = (gen: WriteGeneration, edit: DraftEdit): string | undefined => {
    if (gen.isReadingForRestart) return RESTART_READING_MESSAGE;
    const isBlocked = gen.operations.some(
      (entry) =>
        !entry.settled &&
        ((isStructuralEdit(entry.edit) && editsOverlap(entry.edit, edit)) ||
          (edit.kind === "create-directory" &&
            entry.isNewFile &&
            entry.edit.kind === "write" &&
            entry.edit.path === edit.path)),
    );
    return isBlocked ? PREVIOUS_EDIT_PENDING_MESSAGE : undefined;
  };

  const newFileRefusalOf = (gen: WriteGeneration, path: string): string | undefined => {
    const isBlocked = gen.operations.some(
      (entry) =>
        !entry.settled &&
        ((entry.edit.kind === "rename" && entry.edit.to === path) ||
          (entry.edit.kind === "create-directory" && entry.edit.path === path)),
    );
    return isBlocked ? PREVIOUS_EDIT_PENDING_MESSAGE : undefined;
  };

  const submitStructural = (edit: DraftEdit, run: () => Promise<void>): Promise<void> => {
    const gen = currentGeneration;
    const refusal = refusalOf(gen, edit);
    if (refusal !== undefined) return Promise.reject(createStructuralEditRefusedError(refusal));
    const promise = guardOperation(gen, run);
    trackOperation(gen, edit, promise);
    return promise;
  };

  const makeApi = (kind: "files" | "editorFiles"): NodeRuntime["files"] => ({
    tree,
    changes: {
      subscribe: (onChange) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
    },
    exists: (path) => readLatest(kind, (files) => files.exists(path)),
    read: (path) => readLatest(kind, (files) => files.read(path)),
    readAll: (options) => target[kind].readAll(options),
    write: (path, contents) => {
      const gen = currentGeneration;
      const isNewFile = kind === "files";
      if (isNewFile) {
        const refusal = newFileRefusalOf(gen, path);
        if (refusal !== undefined) {
          return Promise.reject(createStructuralEditRefusedError(refusal));
        }
      }
      const promise = enqueueWrite(gen, path, () => target[kind].write(path, contents));
      trackOperation(gen, { kind: "write", path, contents }, promise, isNewFile);
      return promise;
    },
    createDirectory: (path) =>
      submitStructural({ kind: "create-directory", path }, () =>
        target[kind].createDirectory(path),
      ),
    rename: (from, to) =>
      submitStructural({ kind: "rename", from, to }, () => target[kind].rename(from, to)),
    remove: (path) => submitStructural({ kind: "remove", path }, () => target[kind].remove(path)),
  });

  const apiFiles = makeApi("files");
  const apiEditorFiles = makeApi("editorFiles");
  resetCounts.set(apiFiles, () => resets);
  resetCounts.set(apiEditorFiles, () => resets);

  return {
    files: apiFiles,
    editorFiles: apiEditorFiles,
    switchTo: bindTarget,
    discardPendingWrites: ({ reset = false } = {}) => {
      if (reset) resets += 1;
      const old = currentGeneration;
      old.discarded = true;
      currentGeneration = createGeneration();
      const callbacks = [...old.onDiscard];
      old.onDiscard.clear();
      for (const resolve of callbacks) resolve();
    },
    recordEdits: () => {
      const gen = currentGeneration;
      const token = Symbol();
      const startedAt = settleSeq;
      let stopped = false;
      gen.recorders.add(token);
      return {
        stop: () => {
          if (stopped) return [];
          stopped = true;
          gen.recorders.delete(token);
          const edits = collectOperations(gen, startedAt).map(({ edit, timing }) => ({
            edit,
            timing,
          }));
          trimSettled(gen);
          return edits;
        },
        hasStructuralEdits: () =>
          collectOperations(gen, startedAt).some(
            ({ edit, timing }) => timing !== "before-read" && isStructuralEdit(edit),
          ),
        pendingStructural: () =>
          collectOperations(gen, startedAt)
            .filter(({ edit, timing }) => timing === "pending" && isStructuralEdit(edit))
            .map(({ done }) => done),
      };
    },
    refuseStructuralEdits: () => {
      const gen = currentGeneration;
      gen.isReadingForRestart = true;
      return () => {
        gen.isReadingForRestart = false;
      };
    },
  };
}
