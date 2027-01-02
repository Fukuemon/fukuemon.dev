import type { ArticleState } from "../../../infrastructure/article-link/article-connection";

/** Node の画面の値から、記事に知らせる状態を作る。 */
export const nodeArticleState = ({
  pane,
  startup,
  bootFailed,
  booted,
  busy,
  running,
  canRun,
  canSave,
  overLimit,
  saveFailed,
  conflicted,
  savePending,
}: {
  pane: ArticleState["pane"];
  startup: { kind: string };
  bootFailed: boolean;
  /** 実行環境を起動できたか。 */
  booted: boolean;
  busy: boolean;
  running: boolean;
  canRun: boolean;
  canSave: boolean;
  overLimit: boolean;
  saveFailed: boolean;
  conflicted: boolean;
  savePending: boolean;
}): Omit<ArticleState, "project"> => ({
  pane,
  boot: bootFailed ? "failed" : booted ? "ready" : startup.kind === "idle" ? "idle" : "booting",
  running,
  canRun: canRun && !busy,
  save: !canSave
    ? "unavailable"
    : // constraint: 記事が閉じた面の上にも知らせるのは failed と over-limit だけなので、別のタブの保存で止めた間は over-limit を送る
      overLimit || conflicted
      ? "over-limit"
      : saveFailed
        ? "failed"
        : savePending
          ? "unsaved"
          : "saved",
});
