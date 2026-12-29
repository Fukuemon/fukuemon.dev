import { useEffect, useEffectEvent } from "react";

import { type ArticleCommand, articleLink } from "./article-connection";

/** 描いている間、記事の操作を受ける。handler は、最後に描いた値を読む。 */
export function useArticleCommand(
  type: ArticleCommand["type"],
  handler: (command: ArticleCommand) => void,
): void {
  const handle = useEffectEvent(handler);
  useEffect(() => articleLink.onCommand(type, (command) => handle(command)), [type]);
}
