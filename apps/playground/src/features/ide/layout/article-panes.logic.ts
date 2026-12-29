import type { ArticlePane } from "../../../infrastructure/article-link/article-connection";

/** Node の教材で記事に知らせるペイン。DB を使う教材だけ sql を足す。 */
export const nodeArticlePanes = (database: boolean): ArticlePane[] =>
  (["editor", "preview", "log", "terminal", ...(database ? (["sql"] as const) : [])] as const).map(
    (id) => ({ id, available: true }),
  );
