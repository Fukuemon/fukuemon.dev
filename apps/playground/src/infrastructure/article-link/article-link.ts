import {
  type ArticleMessage,
  type FrameMessage,
  MESSAGE_VERSION,
  parseArticleMessage,
} from "@fukuemon/playground-project/messages";

import type { SwitchDecision } from "../../domain/project/article-switch.logic";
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

/** 記事のメッセージを送る枠の window のうち、送る側が使う部分 */
type ArticleSenderWindow = {
  readonly parent: { postMessage(message: unknown, targetOrigin: string): void };
};

/**
 * 記事のページ（枠の親）へメッセージを送る。
 *
 * @param message - 送るメッセージ
 * @param options - 送る window と、記事の origin
 * @example
 * sendToArticle({ type: "expand", version: 1 });
 */
export function sendToArticle(
  message: FrameMessage,
  { frame = window, origin = SITE_ORIGIN }: { frame?: ArticleSenderWindow; origin?: string } = {},
): void {
  frame.parent.postMessage(message, origin);
}

/**
 * prepare-switch の判定を待ち、同じ requestId の switch-result を記事へ送る。判定が失敗したときは、記事に確認を出させる。
 *
 * @param requestId - 届いた prepare-switch の requestId
 * @param prepare - 保存して判定する関数
 * @param send - 記事へ送る関数
 * @example
 * void answerPrepareSwitch("1", async () => ({ result: "ready" }));
 */
export async function answerPrepareSwitch(
  requestId: string,
  prepare: () => Promise<SwitchDecision>,
  send: (message: FrameMessage) => void = sendToArticle,
): Promise<void> {
  const decision = await prepare().catch((error: unknown): SwitchDecision => {
    console.error("切り替える前の保存に失敗した", error);
    return { result: "confirm", reason: "保存を確かめられませんでした。" };
  });
  send({ type: "switch-result", version: MESSAGE_VERSION, requestId, ...decision });
}
