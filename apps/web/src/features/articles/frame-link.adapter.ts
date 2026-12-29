/**
 * 記事と実行環境の枠の postMessage の受け口と、教材の切り替えの応答を待つ処理。
 * zod を記事の初回の表示に含めないように、検証の関数は呼ぶ側が動的に読み込んで渡す。
 */
import type { FrameMessage } from "@fukuemon/playground-project/messages";

/** 切り替えの応答を待つ上限。超えたら保存を確かめられないとする */
export const SWITCH_TIMEOUT_MS = 5000;

type Received = { origin: string; source: unknown; data: unknown };

type MessageWindow = {
  addEventListener(type: "message", listener: (event: Received) => void): void;
};

/**
 * 枠からのメッセージの受け口を登録する。送り元の origin が枠のサイトで、window が対象の iframe のものだけを読み、
 * 形かバージョンが合わないものと合わせて捨てる。
 *
 * @param onMessage - 受け付けたメッセージを受け取る関数
 * @param options - 対象の window を返す関数、受け付ける origin、検証の関数、受ける window
 * @example
 * listenToFrame(handle, { source: () => iframe.contentWindow, origin, parse: parseFrameMessage });
 */
export function listenToFrame(
  onMessage: (message: FrameMessage) => void,
  {
    source,
    origin,
    parse,
    target = window,
  }: {
    source: () => unknown;
    origin: string;
    parse: (data: unknown) => FrameMessage | undefined;
    target?: MessageWindow;
  },
): void {
  target.addEventListener("message", (event) => {
    // constraint: プレビューで動く訪問者のコードも postMessage を送れるので、origin と window の両方を確かめてから data を読む（docs/adr/article-bar-controls-embed-frame.md）
    if (event.origin !== origin || event.source === null || event.source !== source()) return;
    const message = parse(event.data);
    if (message) onMessage(message);
  });
}

/** `prepare-switch` の応答。`timeout` は応答が届かなかった。`superseded` は後の切り替えに置き換わった */
export type SwitchAnswer =
  | Readonly<{ result: "ready" }>
  | Readonly<{ result: "confirm"; reason: string }>
  | Readonly<{ result: "blocked" }>
  | Readonly<{ result: "timeout" }>
  | Readonly<{ result: "superseded" }>;

type SwitchResult = Extract<FrameMessage, { type: "switch-result" }>;

/** 切り替えの要求を 1 つだけ持ち、最後の `requestId` の応答だけを使う */
export type SwitchRequests = {
  request: (send: (requestId: string) => void) => Promise<SwitchAnswer>;
  settle: (message: SwitchResult) => void;
  cancel: () => void;
};

/**
 * 切り替えの要求の待ち合わせを作る。
 *
 * @param createId - 要求ごとの重ならない ID を返す関数
 * @returns 要求、応答の受け取り、取り消し
 * @example
 * const answer = await createSwitchRequests().request((requestId) => send({ requestId }));
 */
export function createSwitchRequests(
  createId: () => string = () => crypto.randomUUID(),
): SwitchRequests {
  let pending: { id: string; done: (answer: SwitchAnswer) => void } | undefined;
  const finish = (answer: SwitchAnswer) => {
    const current = pending;
    pending = undefined;
    current?.done(answer);
  };
  return {
    request(send) {
      finish({ result: "superseded" });
      const id = createId();
      return new Promise((resolve) => {
        const timer = setTimeout(() => finish({ result: "timeout" }), SWITCH_TIMEOUT_MS);
        pending = {
          id,
          done(answer) {
            clearTimeout(timer);
            resolve(answer);
          },
        };
        send(id);
      });
    },
    settle(message) {
      if (message.requestId !== pending?.id) return;
      finish(
        message.result === "confirm"
          ? { result: "confirm", reason: message.reason }
          : { result: message.result },
      );
    },
    cancel: () => finish({ result: "superseded" }),
  };
}
