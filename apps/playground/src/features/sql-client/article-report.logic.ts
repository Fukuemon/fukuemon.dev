import type {
  ArticlePane,
  ArticleState,
} from "../../infrastructure/article-link/article-connection";

/** SQL だけの教材で記事に知らせるペイン。結果の面を preview にし、ログとターミナルは理由を付けて使えないとする。 */
export const SQL_ARTICLE_PANES: readonly ArticlePane[] = [
  { id: "editor", available: true },
  { id: "preview", available: true },
  { id: "log", available: false, reason: "SQL の教材では、ログは使えません。" },
  { id: "terminal", available: false, reason: "SQL の教材では、ターミナルは使えません。" },
];

/** SQL だけの画面の値から、記事に知らせる状態を作る。 */
export const sqlArticleState = ({
  pane,
  ran,
  running,
  canSave,
  saveFailed,
  conflicted,
  queryUnsaved,
}: {
  /** 選んでいるタブの id。 */
  pane: string;
  /** 訪問者が SQL を 1 回でも実行したか。 */
  ran: boolean;
  running: boolean;
  canSave: boolean;
  saveFailed: boolean;
  conflicted: boolean;
  queryUnsaved: boolean;
}): Omit<ArticleState, "project"> => ({
  pane: pane === "input" ? "editor" : "preview",
  boot: ran ? "ready" : "idle",
  running,
  canRun: true,
  save: !canSave
    ? "unavailable"
    : // constraint: 記事が閉じた面の上にも知らせるのは failed と over-limit だけなので、別のタブの保存で止めた間は over-limit を送る
      conflicted
      ? "over-limit"
      : saveFailed
        ? "failed"
        : queryUnsaved
          ? "unsaved"
          : "saved",
});
