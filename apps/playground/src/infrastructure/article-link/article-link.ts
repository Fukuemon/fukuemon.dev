import { type ArticleMessage, parseArticleMessage } from "@fukuemon/playground-project/messages";

import { SITE_ORIGIN } from "../../shared/lib/site-origin";

/** 記事のメッセージを受ける枠の window のうち、受け口が使う部分 */
type ArticleFrameWindow = {
  readonly parent: unknown;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
};

/**
 * 記事のページからのメッセージの受け口を登録する。
 * 送り元の origin が記事のサイトで、window が親のものだけを読み、形かバージョンが合わないものと合わせて捨てる。
 *
 * @param onMessage - 受け付けたメッセージを受け取る関数
 * @param options - 受ける window と、受け付ける origin
 * @example
 * listenToArticle((message) => console.log(message.type));
 */
export function listenToArticle(
  onMessage: (message: ArticleMessage) => void,
  { frame = window, origin = SITE_ORIGIN }: { frame?: ArticleFrameWindow; origin?: string } = {},
): void {
  frame.addEventListener("message", (event) => {
    // constraint: プレビューで動く訪問者のコードも postMessage を送れるので、origin と window の両方を確かめてから data を読む（docs/adr/article-bar-controls-embed-frame.md）
    if (event.origin !== origin || event.source !== frame.parent) return;
    const message = parseArticleMessage(event.data);
    if (message) onMessage(message);
  });
}
