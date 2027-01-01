import {
  type ArticleMessage,
  type FrameMessage,
  MESSAGE_VERSION,
  type PaneId,
} from "@fukuemon/playground-project/messages";

import {
  type SwitchDecision,
  type SwitchTool,
  switchDecision,
} from "../../domain/project/article-switch.logic";
import type { ManualSaveResult } from "../../shared/lib/manual-save";
import { lowArticleWindowStore } from "../../shared/layout/article-window";
import { NOT_TYPING, type Typing, typingStore } from "../../shared/layout/typing";
import type { PaneRequest } from "../../shared/lib/pane-request";
import { SITE_ORIGIN } from "../../shared/lib/site-origin";
import type { PendingReset } from "../../shared/store/pending-reset";
import { settlePendingReset } from "../../shared/store/settle-pending-reset";
import { createStore, type WritableStore } from "../../shared/store/store";

/** 記事から受けた接続の要求。count は `connect` を受けた回数で、同じ値の要求でも増える。 */
export type ArticleConnection = {
  controlsPanes: boolean;
  count: number;
  /** 記事が「保存」と「実行」を枠の帯に出すよう求めたか。 */
  actionsInFrame: boolean;
  /** 記事が、「保存」と「実行」を自分のバーに出すと知らせたか。知らせを受ける前は false。 */
  actionsInBar: boolean;
  /** 最後に受けた置き場の要求の番号。 */
  actionsRequest: number;
  /** 記事が、面を閉じる「✕」を枠の帯に出すよう求めたか。 */
  closeInFrame: boolean;
  /** 記事の下のバーが枠の下端を覆う高さ（px）。知らせを受ける前は持たない。 */
  bottomRoom?: number;
};

/** 記事が枠に頼む操作のメッセージ。 */
export type ArticleCommand = Extract<ArticleMessage, { type: "save" | "run" | "prepare-switch" }>;

/** 枠が `ready` で知らせる、ペインが使えるかどうかと理由。 */
export type ArticlePane = Extract<FrameMessage, { type: "ready" }>["panes"][number];

/** 枠が `state` で知らせる値。 */
export type ArticleState = Omit<Extract<FrameMessage, { type: "state" }>, "type" | "version">;

/** 開いた教材の、記事へ知らせる値。 */
export type ArticleReport = {
  project: string;
  panes: readonly ArticlePane[];
  state: Omit<ArticleState, "project">;
  /** `npm install` の途中なら true。`npm install` をしない画面は省く。 */
  installing?: boolean;
  /** 帯に「✕」を置ける画面なら true。帯の無い画面は省く。 */
  closable?: boolean;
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
 * 確定待ちを終わらせて保存し、切り替えてよいかを返す。
 *
 * @param pending - 「初期の状態に戻す」の確定待ち
 * @param save - 実行せずに保存する関数
 * @param losesData - 保存の後に、切り替えると消えるデータがあるかを返す関数
 * @param tool - 教材の種類。確認の文が伝える、消えるデータを決める
 * @returns 確認のダイアログを出したときは blocked、戻せなかったときは confirm で、ほかは保存の結末と消えるデータで決める
 */
export async function decideSwitch(
  pending: PendingReset,
  save: () => Promise<ManualSaveResult>,
  losesData: () => boolean,
  tool: SwitchTool,
): Promise<SwitchDecision> {
  for (;;) {
    const settled = await settlePendingReset(pending);
    if (settled === "dirty") return { result: "blocked" };
    if (settled === "failed") {
      return { result: "confirm", reason: "初期の状態に戻せませんでした。" };
    }
    const saved = await save();
    // constraint: 保存を待つ間に始まった確定待ちは、確定して保存し直してから応答する。応答の後に切り替わると、戻らない
    if (pending.state.getSnapshot() === "none") return switchDecision(saved, losesData(), tool);
  }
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
    return { result: "confirm", reason: "保存を確認できませんでした。" };
  });
  send({ type: "switch-result", version: MESSAGE_VERSION, requestId, ...decision });
}

/**
 * 記事との接続の状態を作る。画面を開く前に届いた `connect` は持っておき、開いた画面が読む。
 *
 * @param send - 枠から記事へ送る関数
 * @returns 接続と開くペインの要求の Store、受けたメッセージの取り込み、操作の登録、画面ごとの知らせ、面を広げる要求
 */
export function createArticleLink(
  send: (message: FrameMessage) => void = sendToArticle,
  typing: WritableStore<Typing> = typingStore,
  lowWindow: WritableStore<boolean> = lowArticleWindowStore,
) {
  const connection = createStore<ArticleConnection | undefined>(undefined);
  const paneRequest = createStore<PaneRequest<PaneId> | undefined>(undefined);
  let readySent = false;
  const handlers: Partial<
    Record<ArticleCommand["type"], ((command: ArticleCommand) => void) | undefined>
  > = {};

  return {
    connection,
    paneRequest,
    /** 記事から受けたメッセージのうち、接続、開くペイン、入力中とウィンドウの高さの知らせ、操作を取り込む。操作は、登録が無いときは捨てる。 */
    receive: (message: ArticleMessage) => {
      switch (message.type) {
        case "connect":
          // constraint: 記事は入力中のときだけ ready の後に知らせ直すので、接続し直したら入力中でない状態に戻す
          typing.set(NOT_TYPING);
          connection.set({
            controlsPanes: message.controlsPanes,
            count: (connection.getSnapshot()?.count ?? 0) + 1,
            actionsInFrame: false,
            actionsInBar: false,
            actionsRequest: connection.getSnapshot()?.actionsRequest ?? 0,
            closeInFrame: false,
          });
          return;
        case "place-actions": {
          const current = connection.getSnapshot();
          if (current) {
            connection.set({
              ...current,
              actionsInFrame: message.inFrame,
              actionsInBar: !message.inFrame,
              actionsRequest: message.request,
            });
          }
          return;
        }
        case "place-close": {
          const current = connection.getSnapshot();
          if (current) connection.set({ ...current, closeInFrame: message.inFrame });
          return;
        }
        case "set-bottom-room": {
          const current = connection.getSnapshot();
          if (current) connection.set({ ...current, bottomRoom: message.height });
          return;
        }
        case "set-typing":
          typing.set({ typing: message.typing, hideFileTabs: message.hideFileTabs });
          return;
        case "set-window-height":
          lowWindow.set(message.low);
          return;
        case "show-pane":
          paneRequest.set({ pane: message.pane, focus: message.focus });
          return;
        case "save":
        case "run":
        case "prepare-switch":
          handlers[message.type]?.(message);
          return;
        case "set-theme":
          return;
      }
    },
    /**
     * 記事の操作を行う関数を登録する。操作ごとに 1 つだけを持ち、後の登録が前の登録を置き換える。
     *
     * @returns 登録を外す関数
     */
    onCommand: (type: ArticleCommand["type"], handler: (command: ArticleCommand) => void) => {
      handlers[type] = handler;
      return () => {
        if (handlers[type] === handler) handlers[type] = undefined;
      };
    },
    /**
     * 1 つの画面の知らせを作る。呼ぶたびに、`connect` を受けた直後なら `ready` と `state` を送り、ほかは `state` が変わったときだけ送る。
     * `install-state` は、`installing` が最後に知らせた値から変わったときに送る。`ready` の直後の値は false とみなす。
     */
    createReporter: () => {
      let reported = 0;
      let lastState: string | undefined;
      let answered: number | undefined;
      let reportedInstalling = false;
      let closePlaced = false;
      let roomPlaced = false;
      return ({ project, panes, state, installing = false, closable = false }: ArticleReport) => {
        const current = connection.getSnapshot();
        if (!current) return;
        if (current.count !== reported) {
          reported = current.count;
          lastState = undefined;
          reportedInstalling = false;
          closePlaced = false;
          roomPlaced = false;
          readySent = true;
          send({ type: "ready", version: MESSAGE_VERSION, project, panes: [...panes] });
        }
        const inFrame = current.controlsPanes && current.actionsInFrame;
        // constraint: 描いた後の Effect から呼ばれるので、知らせる時点で枠の帯にボタンがある
        if (inFrame && current.actionsRequest !== answered) {
          answered = current.actionsRequest;
          const request = answered;
          send({ type: "actions-placed", version: MESSAGE_VERSION, project, request });
        }
        const close = closable && current.closeInFrame && !current.controlsPanes;
        // constraint: 描いた後の Effect から呼ばれるので、知らせる時点で枠の帯に「✕」がある
        if (close && !closePlaced) {
          send({ type: "close-placed", version: MESSAGE_VERSION, project });
        }
        closePlaced = close;
        // constraint: watchBottomRoom は接続の知らせで余白を足すので、描いた後の Effect から呼ばれるここでは足し終えている
        if (current.controlsPanes && current.bottomRoom !== undefined && !roomPlaced) {
          roomPlaced = true;
          send({ type: "bottom-room-placed", version: MESSAGE_VERSION, project });
        }
        const next = JSON.stringify(state);
        if (next !== lastState) {
          lastState = next;
          send({ type: "state", version: MESSAGE_VERSION, project, ...state });
        }
        if (installing !== reportedInstalling) {
          reportedInstalling = installing;
          send({ type: "install-state", version: MESSAGE_VERSION, project, installing });
        }
      };
    },
    /** 面を閉じるよう記事に求める。 */
    closePane: (project: string) => {
      send({ type: "close-pane", version: MESSAGE_VERSION, project });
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

/** 枠の通知とお知らせのボタンが避ける、下端に置く見えない行を作る。 */
function createAvoidRow(target: Document): HTMLDivElement {
  const row = target.createElement("div");
  row.dataset["toastAvoid"] = "bottom";
  row.ariaHidden = "true";
  row.style.cssText = "position: fixed; inset-inline: 0; bottom: 0; pointer-events: none;";
  return row;
}

/** 覆う高さを文書と見えない行に書く。0 のときは消す。 */
function applyBottomRoom(target: Document, row: HTMLElement, room: number): void {
  const { style } = target.documentElement;
  if (room === 0) {
    style.removeProperty("--app-pane-tabs-bar-room");
    row.remove();
    return;
  }
  style.setProperty("--app-pane-tabs-bar-room", `${room}px`);
  row.style.height = `${room}px`;
  target.body.append(row);
}

/**
 * 記事の下のバーが枠に重なる高さを、ペインの中身の末尾の余白にする。
 * `--app-pane-tabs-bar-room` を文書に書き、枠の通知とお知らせのボタンが避ける、見えない行を下端に置く。
 *
 * @param target - 余白を足す文書
 * @param connection - 記事との接続の Store
 */
export function watchBottomRoom(
  target: Document,
  connection: Pick<
    typeof articleLink.connection,
    "getSnapshot" | "subscribe"
  > = articleLink.connection,
): void {
  const row = createAvoidRow(target);
  let applied = 0;
  connection.subscribe(() => {
    const current = connection.getSnapshot();
    const room = current?.controlsPanes ? (current.bottomRoom ?? 0) : 0;
    if (room === applied) return;
    applied = room;
    applyBottomRoom(target, row, room);
  });
}
