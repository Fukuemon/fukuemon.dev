import { type WritableStore, createStore } from "./store";

/** none は確定待ちでない、pending は「取り消す」を出している、committing は確定している間である。 */
export type PendingResetState = "none" | "pending" | "committing";

/** 確定のしかた。leaving は、このページを離れる直前の確定で、起動し直さない。 */
export type CommitOptions = { leaving?: boolean };

/** 戻せなかった理由。in-use は別のタブが DB を使っていること、other はそのほかである。 */
export type ResetFailure = "in-use" | "other";

/** apply がこの例外を投げると、何も消さずに確定待ちを終え、確認のダイアログを求める。 */
export const resetNeedsConfirm = new Error("初期の状態に戻す前に、確認が要る");

/** 確認を出さない「初期の状態に戻す」を、消すのを遅らせて取り消せるようにする状態と操作。 */
export type PendingReset = {
  state: WritableStore<PendingResetState>;
  /** DB を書き換えた後に確定しようとして、確認のダイアログを出すときは true である。 */
  confirmRequested: WritableStore<boolean>;
  /** 最後の確定で消せなかったときの理由。消せたときと、確定していないときは undefined である。 */
  failed: WritableStore<ResetFailure | undefined>;
  /** 確定に成功した回数。 */
  commits: WritableStore<number>;
  /** 確定待ちを始める。確定待ちと確定の間は何もしない。 */
  start: () => void;
  /** 確定待ちをやめ、何も消さない。 */
  undo: () => void;
  /**
   * 確定する。確定待ちでないときと、この呼び出しで確定できたときは true を返し、呼んだ側は元の操作を続ける。
   * 確定の途中の呼び出し、消せなかったとき、確認が要るときは false を返し、呼んだ側は操作をやめる。
   * 書き換えの判定を待つ間の呼び出しは、待っている確定と同じ結果を返す。待つ間に undo を呼ぶと false を返す。
   */
  commit: (options?: CommitOptions) => Promise<boolean>;
};

/** 確定する。isDirty の確認から apply の呼び出しまでは、同期で進む。 */
async function applyReset(
  {
    state,
    confirmRequested,
    failed,
    commits,
    isDirty,
    apply,
    end,
    failureOf,
  }: Pick<PendingReset, "state" | "confirmRequested" | "failed" | "commits"> & {
    failureOf: () => ResetFailure;
    isDirty: () => boolean;
    apply: (options: CommitOptions) => Promise<void>;
    end: () => void;
  },
  options: CommitOptions,
): Promise<boolean> {
  const askConfirm = () => {
    end();
    confirmRequested.set(true);
    return false;
  };
  if (isDirty()) return askConfirm();
  state.set("committing");
  try {
    await apply(options);
  } catch (error) {
    if (error === resetNeedsConfirm) return askConfirm();
    console.error("初期の状態に戻せない", error);
    end();
    failed.set(failureOf());
    return false;
  }
  end();
  commits.set(commits.getSnapshot() + 1);
  return true;
}

/**
 * PendingReset を作る。isDirty が true のときは確定せず、確定待ちをやめて確認を求める。
 * judge は、isDirty を読む前に待つものがあるときに Promise を返す。待つ間の state は pending のままである。
 * failureOf は、apply が失敗した直後に呼び、その理由を返す。
 * onStart は確定待ちを始めるとき、onEnd は確定待ちが終わって none にする直前に呼ぶ。
 */
export function createPendingReset({
  isDirty,
  apply,
  judge = () => undefined,
  onStart = () => undefined,
  onEnd = () => undefined,
  failureOf = () => "other",
}: {
  isDirty: () => boolean;
  apply: (options: CommitOptions) => Promise<void>;
  judge?: () => Promise<void> | undefined;
  onStart?: () => void;
  onEnd?: () => void;
  failureOf?: () => ResetFailure;
}): PendingReset {
  const state = createStore<PendingResetState>("none");
  const confirmRequested = createStore(false);
  const failed = createStore<ResetFailure | undefined>(undefined);
  const commits = createStore(0);
  /** 判定を待っている確定。 */
  let judging: Promise<boolean> | undefined;
  const end = () => {
    judging = undefined;
    onEnd();
    state.set("none");
  };
  const finish = (options: CommitOptions) =>
    applyReset(
      { state, confirmRequested, failed, commits, isDirty, apply, end, failureOf },
      options,
    );
  return {
    state,
    confirmRequested,
    failed,
    commits,
    start: () => {
      if (state.getSnapshot() !== "none") return;
      failed.set(undefined);
      onStart();
      state.set("pending");
    },
    undo: () => {
      if (state.getSnapshot() === "pending") end();
    },
    commit: (options = {}) => {
      if (state.getSnapshot() === "none") return Promise.resolve(true);
      if (state.getSnapshot() === "committing") return Promise.resolve(false);
      if (judging) return judging;
      const waiting = judge();
      if (!waiting) return finish(options);
      const run: Promise<boolean> = waiting
        .catch((error: unknown) => {
          console.error("DB の書き換えの判定を待てない", error);
        })
        .then(() => {
          // constraint: 待つ間に取り消した確定は、後で始めた確定待ちを確定しない
          if (judging !== run) return false;
          judging = undefined;
          return finish(options);
        });
      judging = run;
      return run;
    },
  };
}
