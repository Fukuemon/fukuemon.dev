import { useEffect, useState } from "react";

import { useStore } from "../../shared/store/useStore";
import { type ArticleReport, articleLink } from "./article-connection";

/** 記事と接続している間、教材の使えるペインと状態を記事へ知らせる。report が undefined のときは何も送らない。 */
export function useArticleReport(report: ArticleReport | undefined) {
  // constraint: 値が変わらない 2 回目の connect でも描き直して返し直すので、接続を購読する
  useStore(articleLink.connection);
  const [send] = useState(() => articleLink.createReporter());
  useEffect(() => {
    if (report) send(report);
  });
}
