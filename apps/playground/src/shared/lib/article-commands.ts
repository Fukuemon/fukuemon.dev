import type { ArticleMessage } from "@fukuemon/playground-project/messages";

/** 記事が枠に頼む操作のメッセージ。 */
export type ArticleCommand = Extract<ArticleMessage, { type: "save" | "run" | "prepare-switch" }>;

type Handler = (command: ArticleCommand) => void;

const handlers: Partial<Record<ArticleCommand["type"], Handler | undefined>> = {};

/**
 * 記事の操作を行う関数を登録する。操作ごとに 1 つだけを持ち、後の登録が前の登録を置き換える。
 *
 * @returns 登録を外す関数
 */
export function onArticleCommand(type: ArticleCommand["type"], handler: Handler): () => void {
  handlers[type] = handler;
  return () => {
    if (handlers[type] === handler) handlers[type] = undefined;
  };
}

/** 記事の操作のメッセージを、登録した関数に渡す。画面がまだ無く、登録が無いときは捨てる。 */
export function dispatchArticleCommand(message: ArticleMessage): void {
  switch (message.type) {
    case "save":
    case "run":
    case "prepare-switch":
      handlers[message.type]?.(message);
      return;
    case "connect":
    case "show-pane":
    case "set-theme":
      return;
  }
}
