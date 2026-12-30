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
  savePending: boolean;
}): Omit<ArticleState, "project"> => ({
  pane,
  boot: bootFailed ? "failed" : booted ? "ready" : startup.kind === "idle" ? "idle" : "booting",
  running,
  canRun: canRun && !busy,
  save: !canSave
    ? "unavailable"
    : overLimit
      ? "over-limit"
      : saveFailed
        ? "failed"
        : savePending
          ? "unsaved"
          : "saved",
});
