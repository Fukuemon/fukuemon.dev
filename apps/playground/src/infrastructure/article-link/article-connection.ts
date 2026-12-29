import {
  type ArticleMessage,
  type FrameMessage,
  MESSAGE_VERSION,
  type PaneId,
} from "@fukuemon/playground-project/messages";

import { SITE_ORIGIN } from "../../shared/lib/site-origin";
import { createStore } from "../../shared/store/store";

/** 記事から受けた接続の要求。count は `connect` を受けた回数で、同じ値の要求でも増える。 */
export type ArticleConnection = { controlsPanes: boolean; count: number };

/** 記事から受けた、開くペインの要求。 */
export type PaneRequest = { pane: PaneId; focus: boolean };

/** 枠が `ready` で知らせる、ペインが使えるかどうかと理由。 */
export type ArticlePane = Extract<FrameMessage, { type: "ready" }>["panes"][number];

/** 枠が `state` で知らせる値。 */
export type ArticleState = Omit<Extract<FrameMessage, { type: "state" }>, "type" | "version">;

/** 開いた教材の、記事へ知らせる値。 */
export type ArticleReport = {
  project: string;
  panes: readonly ArticlePane[];
  state: Omit<ArticleState, "project">;
};

/** 枠から記事へ送る window の部分。 */
type ArticleSenderWindow = {
  readonly parent: { postMessage(message: unknown, targetOrigin: string): void } | null;
};

/**
 * 記事のサイトの origin の親の window にだけ、メッセージを送る。親が別の origin のときは、ブラウザが捨てる。
 *
 * @param message - 送るメッセージ
 * @param options - 送る window と、宛先の origin
 */
export function sendToArticle(
  message: FrameMessage,
  { frame = window, origin = SITE_ORIGIN }: { frame?: ArticleSenderWindow; origin?: string } = {},
): void {
  frame.parent?.postMessage(message, origin);
}

/**
 * 記事との接続の状態を作る。画面を開く前に届いた `connect` は持っておき、開いた画面が読む。
 *
 * @param send - 枠から記事へ送る関数
 * @returns 接続と開くペインの要求の Store、受けたメッセージの取り込み、画面ごとの知らせ、面を広げる要求
 */
export function createArticleLink(send: (message: FrameMessage) => void = sendToArticle) {
  const connection = createStore<ArticleConnection | undefined>(undefined);
  const paneRequest = createStore<PaneRequest | undefined>(undefined);
  let readySent = false;

  return {
    connection,
    paneRequest,
    /** 記事から受けたメッセージのうち、接続と開くペインを取り込む。ほかのメッセージは何もしない。 */
    receive: (message: ArticleMessage) => {
      if (message.type === "connect") {
        connection.set({
          controlsPanes: message.controlsPanes,
          count: (connection.getSnapshot()?.count ?? 0) + 1,
        });
      }
      if (message.type === "show-pane") {
        paneRequest.set({ pane: message.pane, focus: message.focus });
      }
    },
    /**
     * 1 つの画面の知らせを作る。呼ぶたびに、`connect` を受けた直後なら `ready` と `state` を送り、ほかは `state` が変わったときだけ送る。
     */
    createReporter: () => {
      let reported = 0;
      let lastState: string | undefined;
      return ({ project, panes, state }: ArticleReport) => {
        const current = connection.getSnapshot();
        if (!current) return;
        if (current.count !== reported) {
          reported = current.count;
          lastState = undefined;
          readySent = true;
          send({ type: "ready", version: MESSAGE_VERSION, project, panes: [...panes] });
        }
        const next = JSON.stringify(state);
        if (next === lastState) return;
        lastState = next;
        send({ type: "state", version: MESSAGE_VERSION, project, ...state });
      };
    },
    /** `ready` を送った後に、面を広げるよう記事に求める。 */
    expand: () => {
      if (readySent) send({ type: "expand", version: MESSAGE_VERSION });
    },
  };
}

/** このページの記事との接続。 */
export const articleLink = createArticleLink();

/**
 * エディタを押したか、文字を入力したときに、面を広げるよう記事に求める。
 *
 * @param target - 監視する文書
 * @param expand - 面を広げる要求を送る関数
 */
export function watchEditorUse(target: Document, expand: () => void = articleLink.expand): void {
  const listen = (type: "pointerdown" | "input", selector: string) =>
    target.addEventListener(
      type,
      (event) => {
        if (event.target instanceof Element && event.target.closest(selector)) expand();
      },
      true,
    );
  // constraint: 検索の欄の入力では広げないので、押す操作は本文と行番号の枠に、入力は本文に限る
  listen("pointerdown", ".cm-scroller");
  listen("input", ".cm-content");
}
