import { useEffect, useEffectEvent } from "react";

import { type ArticleCommand, onArticleCommand } from "./article-commands";

/** 描いている間、記事の操作を受ける。handler は、最後に描いた値を読む。 */
export function useArticleCommand(
  type: ArticleCommand["type"],
  handler: (command: ArticleCommand) => void,
): void {
  const handle = useEffectEvent(handler);
  useEffect(() => onArticleCommand(type, (command) => handle(command)), [type]);
}
