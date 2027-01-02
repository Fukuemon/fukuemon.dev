import type { FileContents, Store } from "@fukuemon/node-runtime";

import {
  type ClearOptions,
  type SaveConflict,
  isSaveConflict,
  type Workspace,
  createSaver,
} from "../../../../infrastructure/persistence/workspace";
import {
  type NodeRecord,
  isNodeRecord,
} from "../../../../infrastructure/persistence/node-record.logic";
import { filesToSave, withoutExcludedFromSave } from "../../../../domain/project/save-rules.logic";
import { createStore } from "../../../../shared/store/store";

/** 保存のために読んだ作業ディレクトリ。読んでいる途中で上限を超えたときは over-limit である。 */
export type SaveRead = { kind: "read"; entries: readonly FileContents[] } | { kind: "over-limit" };

/** createRecordSaver に渡す、保存先と、開いたときに読んだレコードの状態。 */
export type RecordSaverOptions = {
  storage: Workspace<NodeRecord>;
  /** 開いたときに読んだレコードから、保存しないファイルを除いたもの。保存したファイルが無いときは undefined である。 */
  record: NodeRecord | undefined;
  /** 除いたファイルがあり、record を IndexedDB に書き直す必要があるか。 */
  needsRewrite: boolean;
  canSave: boolean;
  /** プロジェクトの初期ファイルのバージョン。保存したファイルが無いときと、消した後のレコードに付ける。 */
  projectVersion: string;
  now: () => number;
  /** DB を使うプロジェクトでは、SQL のペインの入力欄の今の SQL を返す。保存するレコードに入れる。 */
  sql?: () => string;
};

/** 訪問者のファイル操作の結末。succeeded は書き込み成功、failed は書き込み失敗、cancelled は再起動などで結果を破棄したときである。 */
export type WriteOutcome = "succeeded" | "failed" | "cancelled";

/** Node のページの保存の状態と判断。どのレコードを書くか、いつ書き直すか、保存の失敗の案内をいつ出し、いつ消すかを持つ。 */
export type RecordSaver = {
  /** IndexedDB に保存したファイルがあるか。 */
  hasSaved: Store<boolean>;
  /** 保存が失敗したときは true である。訪問者の変更の保存が通るか、訪問者の変更が全て保存済みだと分かるか、消せると false に戻る。書き直しの失敗だけで立ったときは、書き直しが通っても false に戻る (apps/playground/adr/save-visitor-files.md)。 */
  saveFailed: Store<boolean>;
  /** 書き込みの前に訪問者の保存が失敗したことを記録し、saveFailed を true にする。書き直しが通っても false に戻らない。 */
  markFailed: () => void;
  /** 最後に読んだ作業ディレクトリが、保存の上限を超えたときは true である。 */
  overLimit: Store<boolean>;
  /** 訪問者の変更のうち、IndexedDB に保存できていないものがあるときは true である。保存できないページ（canSave が false）では、変更の後は戻らない。 */
  savePending: Store<boolean>;
  /** 保存が通っていない変更があるパス。書き込みに失敗したパスも入る。ディレクトリのパスは、その下の全てを指す。保存できないページでは残り続ける。 */
  unsavedPaths: Store<ReadonlySet<string>>;
  /** 最後に読んだ作業ディレクトリのうち、中身が保存されないリンクと、テキストとして読めないファイルのパス。上限を超えて項目が返らない読み込みでは、前の値を残す。 */
  unsavablePaths: Store<ReadonlySet<string>>;
  /** このページで最後に保存が通った時刻。まだ保存していないときと、消した後は undefined である。 */
  savedAt: Store<number | undefined>;
  /** 実行中の訪問者のファイル操作が終わるまで待つ。 */
  writesSettled: () => Promise<void>;
  /** 頼んだ保存が、成功か失敗で終わるまで待つ。 */
  settled: () => Promise<void>;
  /** changeCount の値が count のときまでの変更を保存できていて、未反映の書き込みの失敗が無いか。 */
  isSavedUpTo: (count: number) => boolean;
  /** 訪問者の変更を受けたことを記録する。savePending を true にし、paths を unsavedPaths に足す。 */
  noteChange: (paths?: readonly string[]) => void;
  /**
   * 訪問者のファイル操作を始めたことを記録し、savePending を true にする。返す関数を操作の終わりに呼ぶ。
   * failedPath を渡した操作が失敗したときは、エディタに未反映の入力が残るため、そのパスへの新しい書き込みが成功するまで savePending を保つ。
   */
  beginWrite: (failedPath?: string) => (outcome: WriteOutcome) => void;
  /** 削除や名前変更を呼んだ時点を表す番号を作る。clearFailedWrite に渡す。 */
  writeBoundary: () => number;
  /** 削除や名前変更で消えたパスの、boundary より前に始めた書き込みの、未反映の失敗の印を外す。boundary を省くと全て外す。 */
  clearFailedWrite: (path: string, boundary?: number) => void;
  /** 実行環境の再起動でエディタを作り直すときに、未反映の書き込み失敗の印をすべて外す。 */
  clearFailedWrites: () => void;
  /** これまでに記録した変更の数。読む前に取り、persist に渡す。 */
  changeCount: () => number;
  /**
   * 読んだ作業ディレクトリを保存する。上限を超えたときは、前に保存したレコードを残し、書き直しだけを試す。
   * readAt は読む前の changeCount である。この保存が通ると、readAt までの変更を保存できた扱いにする。省くと今の changeCount を使う。
   */
  persist: (read: SaveRead, readAt?: number) => void;
  /** 書き直しが済んでおらず、新しい保存がキューにも無く、成功もしていなければ、除いた後のレコードを書き直す。 */
  rewriteIfUnsaved: () => void;
  /** 待っている保存を捨て、保存したレコードを消し、保存した中身とその状態を忘れる。消せなかったときは、次の保存で今の中身を書き直す扱いにしてから失敗する。待つ間は、persist と rewriteIfUnsaved を呼ばない。 */
  clear: (options?: ClearOptions) => Promise<void>;
  /** 別のタブがレコードを替えたか消したために、保存を止めている間は true である。この間の persist は書かない。 */
  conflicted: Store<boolean>;
  /** 知らせたときに見たレコードを置き換えてよいことにして、保存を再び始める。書くのは、次の persist である。 */
  keep: () => void;
  /** 別のタブが保存したレコードがあるか。確かめられないときは false である。 */
  changedElsewhere: () => Promise<boolean>;
};

const sameFiles = (a: Record<string, string>, b: Record<string, string> | undefined) =>
  b !== undefined &&
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([path, text]) => Object.hasOwn(b, path) && b[path] === text);

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((value) => b.has(value));

/**
 * Node のページの作業ディレクトリと SQL を 1 つのレコードにして保存する RecordSaver を作る。needsRewrite が true のときは、作った時点で record の書き直しを頼む。
 *
 * @param options - 保存先、開いたときに読んだレコード、保存できるページか、現在時刻を返す関数など
 * @returns 保存の状態の Store と、保存と消去の操作
 */
export function createRecordSaver({
  storage,
  record,
  needsRewrite,
  canSave,
  projectVersion,
  now,
  sql: currentSql,
}: RecordSaverOptions): RecordSaver {
  const hasSaved = createStore(record !== undefined);
  const saveFailed = createStore(false);
  const overLimit = createStore(false);
  const savedAt = createStore<number | undefined>(undefined);
  const conflicted = createStore(false);
  /** 別のタブがレコードを替えたと分かったときに見たレコード。 */
  let conflict: SaveConflict | undefined;
  /** 「このタブの変更を残す」を選び、まだ書けていないときの、置き換えてよいレコード。 */
  let overwrite: { over: unknown } | undefined;
  const stopFor = (error: SaveConflict) => {
    conflict = error;
    overwrite = undefined;
    lastSaved = undefined;
    conflicted.set(true);
  };
  const resume = () => {
    conflict = undefined;
    conflicted.set(false);
  };
  const write = (next: NodeRecord) => {
    // constraint: 保存しないファイルを除く書き直しは、別のタブの保存を消さないように、保存してある最新の記録から除く
    if (rewrites.has(next) && storage.update) {
      return storage.update((stored) =>
        isNodeRecord(stored)
          ? { ...stored, files: withoutExcludedFromSave(stored.files) }
          : undefined,
      );
    }
    return overwrite ? storage.save(next, overwrite) : storage.save(next);
  };
  let writeWaiters: (() => void)[] = [];
  // 保存してあったバージョンを引き継ぐ。初期ファイルのバージョンと違ったことを、保存しても消さない
  let version = record?.version ?? projectVersion;
  let lastSaved = record?.files;
  // 保存したレコードがあるときは、入力欄の最初の SQL を保存済みとみなす。SQL の無いレコードを、訪問者が何も変えないうちに書き直さないためである
  let lastSavedSql = record !== undefined ? currentSql?.() : undefined;
  /** 保存しないパスを落としたレコードのうち、まだ書けていないもの。書けるまで、上限を超えていても書き直す (apps/playground/adr/save-visitor-files.md)。 */
  let pendingRewrite = needsRewrite ? record : undefined;
  // 最後に保存を頼んだレコード。中身が同じ保存が後から待ちに入っても、失敗した保存と見分ける
  let lastQueued: NodeRecord | undefined;
  // キューにあるか書いている書き直しのうち、後の通常の保存に置き換えられていないもの。終わるまで、通知のたびに書き直しを重ねない
  let rewriting: NodeRecord | undefined;
  // 書き直しのレコード。後の通常の保存で rewriting が外れた後も、結果が返ったときに書き直しと見分ける
  const rewrites = new WeakSet<NodeRecord>();
  /** 訪問者の変更の保存の失敗。書き直しが通っても、この失敗で出た案内は消さない (apps/playground/adr/save-visitor-files.md)。 */
  let visitorSaveFailed = false;
  const savePending = createStore(false);
  let changes = 0;
  let savedUpTo = 0;
  let pendingWrites = 0;
  let writeGeneration = 0;
  let writeSeq = 0;
  // ファイルごとに最後に成功した書き込みの世代、未反映のまま残る失敗の世代、削除や名前変更で失効した世代を持つ
  const succeededWriteSeq = new Map<string, number>();
  const failedWrites = new Map<string, number>();
  const invalidatedUpTo = new Map<string, number>();
  const isInvalidated = (path: string, seq: number) => {
    for (const [targetPath, invalidatedSeq] of invalidatedUpTo) {
      if ((path === targetPath || path.startsWith(`${targetPath}/`)) && seq <= invalidatedSeq) {
        return true;
      }
    }
    return false;
  };
  const unsavedPaths = createStore<ReadonlySet<string>>(new Set());
  const unsavablePaths = createStore<ReadonlySet<string>>(new Set());
  const setUnsavablePaths = (next: ReadonlySet<string>) => {
    if (!sameSet(next, unsavablePaths.getSnapshot())) unsavablePaths.set(next);
  };
  // constraint: 値は記録した時点の変更の数。保存が通ったら、読む前の数までのパスを外す
  const changedPaths = new Map<string, number>();
  const updateUnsavedPaths = () => {
    for (const [path, count] of changedPaths) if (count <= savedUpTo) changedPaths.delete(path);
    const next = new Set([...changedPaths.keys(), ...failedWrites.keys()]);
    if (!sameSet(next, unsavedPaths.getSnapshot())) unsavedPaths.set(next);
  };
  const updateSavePending = () => {
    updateUnsavedPaths();
    savePending.set(pendingWrites > 0 || failedWrites.size > 0 || savedUpTo < changes);
    if (pendingWrites > 0) return;
    const waiters = writeWaiters;
    writeWaiters = [];
    for (const resolve of waiters) resolve();
  };
  // 訪問者の変更の保存ごとの、読む前の変更の数。待ちで置き換えられた保存は結果が返らないので、件数ではなく、通った保存の最大値で比べる
  const readAts = new WeakMap<NodeRecord, number>();
  // 頼んだ訪問者の変更の保存のうち、まだ結果が返っていないもの。中身が同じ読み込みは、この保存が通るまで保存できた扱いにしない
  let unsettled: NodeRecord | undefined;
  const settle = (readAt: number) => {
    // 保存できないページでは、書いた扱いでも変更は残らない
    if (!canSave) return;
    savedUpTo = Math.max(savedUpTo, readAt);
    updateSavePending();
  };
  // 保存が通ったときだけ、保存したファイルがある扱いにする。失敗したときは、次の変更で同じ中身も書き直す
  const saver = createSaver<NodeRecord>({
    ...storage,
    save: (next) =>
      write(next).then(
        () => {
          if (!rewrites.has(next)) overwrite = undefined;
          if (next === unsettled) unsettled = undefined;
          const readAt = readAts.get(next);
          if (readAt !== undefined) settle(readAt);
          if (next === rewriting) rewriting = undefined;
          if (!rewrites.has(next)) {
            visitorSaveFailed = false;
            if (canSave) savedAt.set(next.savedAt);
          }
          if (!visitorSaveFailed) saveFailed.set(false);
          // 保存するレコードは、どれも保存しないパスを持たないので、どれが通っても書き直しは済む
          pendingRewrite = undefined;
          hasSaved.set(canSave);
        },
        (error: unknown) => {
          if (next === unsettled) unsettled = undefined;
          if (next === rewriting) rewriting = undefined;
          if (isSaveConflict(error)) {
            stopFor(error);
            throw error;
          }
          if (!rewrites.has(next)) visitorSaveFailed = true;
          saveFailed.set(true);
          // 後から待ちに入った新しい保存があれば、その中身を保存済みの扱いのまま残す
          if (next === lastQueued) lastSaved = undefined;
          throw error;
        },
      ),
  });
  const queue = (next: NodeRecord) => {
    lastQueued = next;
    rewriting = rewrites.has(next) ? next : undefined;
    saver.save(next);
  };
  // シークレットのファイルを IndexedDB に残さないため、開いたときに書き直す
  const rewrite = () => {
    if (!pendingRewrite || rewriting) return;
    const next = { ...pendingRewrite, savedAt: now() };
    rewrites.add(next);
    queue(next);
  };
  rewrite();
  /** 新しい保存がキューにあるか成功したときは、古いレコードで置き換えない。失敗すれば lastSaved が undefined に戻る (apps/playground/adr/save-visitor-files.md)。 */
  const rewriteIfUnsaved = () => {
    if (lastSaved === undefined) rewrite();
  };

  return {
    hasSaved,
    saveFailed,
    overLimit,
    savePending,
    unsavedPaths,
    unsavablePaths,
    savedAt,
    writesSettled: () =>
      pendingWrites === 0
        ? Promise.resolve()
        : new Promise<void>((resolve) => writeWaiters.push(resolve)),
    settled: saver.settled,
    markFailed: () => {
      visitorSaveFailed = true;
      saveFailed.set(true);
    },
    isSavedUpTo: (count) => savedUpTo >= count && failedWrites.size === 0,
    noteChange: (paths = []) => {
      changes++;
      for (const path of paths) changedPaths.set(path, changes);
      updateSavePending();
    },
    beginWrite: (failedPath) => {
      const generation = writeGeneration;
      const seq = failedPath !== undefined ? ++writeSeq : 0;
      pendingWrites++;
      updateSavePending();
      let finished = false;
      return (outcome) => {
        if (finished || generation !== writeGeneration) return;
        finished = true;
        pendingWrites = Math.max(0, pendingWrites - 1);
        if (outcome === "succeeded") {
          if (failedPath !== undefined) {
            succeededWriteSeq.set(
              failedPath,
              Math.max(succeededWriteSeq.get(failedPath) ?? 0, seq),
            );
            if ((failedWrites.get(failedPath) ?? 0) <= seq) failedWrites.delete(failedPath);
          }
          changes++;
        } else if (
          outcome === "failed" &&
          failedPath !== undefined &&
          seq >= (succeededWriteSeq.get(failedPath) ?? 0) &&
          !isInvalidated(failedPath, seq)
        ) {
          failedWrites.set(failedPath, Math.max(failedWrites.get(failedPath) ?? 0, seq));
        }
        updateSavePending();
      };
    },
    writeBoundary: () => ++writeSeq,
    clearFailedWrite: (targetPath, boundary = ++writeSeq) => {
      invalidatedUpTo.set(targetPath, Math.max(invalidatedUpTo.get(targetPath) ?? 0, boundary));
      const prefix = `${targetPath}/`;
      for (const [failedPath, seq] of failedWrites) {
        if (seq < boundary && (failedPath === targetPath || failedPath.startsWith(prefix))) {
          failedWrites.delete(failedPath);
        }
      }
      updateSavePending();
    },
    clearFailedWrites: () => {
      failedWrites.clear();
      succeededWriteSeq.clear();
      invalidatedUpTo.clear();
      updateSavePending();
    },
    changeCount: () => changes,
    rewriteIfUnsaved,
    /** 上限を超えたときは、前に保存したレコードを残す。保存しないパスを落としたレコードだけは書き直す (apps/playground/adr/save-visitor-files.md)。 */
    persist: (read, readAt = changes) => {
      if (read.kind === "read") {
        const unsavable = read.entries.filter(
          ({ kind, text }) => kind === "other" || text === null,
        );
        setUnsavablePaths(new Set(unsavable.map(({ path }) => path)));
      }
      const saving = read.kind === "over-limit" ? read : filesToSave(read.entries);
      overLimit.set(saving.kind === "over-limit");
      if (saving.kind === "over-limit") {
        rewriteIfUnsaved();
        return;
      }
      if (conflict) return;
      const { files } = saving;
      const sql = currentSql?.();
      if (sameFiles(files, lastSaved) && sql === lastSavedSql) {
        // lastSaved は頼んだ時点で替わるので、同じ中身の保存が終わっていなければ、その結果を待つ
        if (unsettled) {
          readAts.set(unsettled, Math.max(readAts.get(unsettled) ?? 0, readAt));
          return;
        }
        settle(readAt);
        // constraint: 書き込みの途中に読んだ古い中身が前と同じでも、失敗の案内を下ろさない
        const allSaved = savedUpTo >= changes && pendingWrites === 0 && failedWrites.size === 0;
        if (allSaved && visitorSaveFailed) {
          visitorSaveFailed = false;
          saveFailed.set(false);
        }
        return;
      }
      lastSaved = files;
      lastSavedSql = sql;
      const next: NodeRecord = {
        files,
        version,
        savedAt: now(),
        ...(sql !== undefined && { sql }),
      };
      readAts.set(next, readAt);
      unsettled = next;
      queue(next);
    },
    conflicted,
    keep: () => {
      if (!conflict) return;
      overwrite = { over: conflict.stored };
      lastSaved = undefined;
      resume();
    },
    changedElsewhere: async () => {
      try {
        return (await storage.changedElsewhere?.()) ?? false;
      } catch (error) {
        console.error("保存してあるレコードを確かめられない", error);
        return false;
      }
    },
    clear: async (options) => {
      // 消すと待ちの書き直しも捨てるので、書き直しの印も外す
      rewriting = undefined;
      try {
        await saver.clear(options);
      } catch (error) {
        // 待っていた保存は捨てたので、次の保存で今の中身を書き直す
        lastSaved = undefined;
        throw error;
      }
      pendingRewrite = undefined;
      overwrite = undefined;
      resume();
      visitorSaveFailed = false;
      saveFailed.set(false);
      version = projectVersion;
      lastSaved = undefined;
      lastSavedSql = undefined;
      hasSaved.set(false);
      savedAt.set(undefined);
      overLimit.set(false);
      unsettled = undefined;
      failedWrites.clear();
      succeededWriteSeq.clear();
      invalidatedUpTo.clear();
      changedPaths.clear();
      setUnsavablePaths(new Set());
      writeGeneration++;
      pendingWrites = 0;
      savedUpTo = changes;
      updateSavePending();
    },
  };
}
