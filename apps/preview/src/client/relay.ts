import {
  CLAIM_MESSAGE,
  CONSOLE_MESSAGE,
  messageType,
  splitScopedPath,
  WHO_MESSAGE,
  type RelayIdentity,
} from "../protocol";

/** 覚えるクライアントの ID の数の上限。超えたら古いものから忘れる。 */
const MAX_CLAIMED_CLIENTS = 1000;

/** 中継のページが使うブラウザの機能。 */
export type RelayDeps = {
  /** 中継のページの origin。 */
  origin: string;
  /** 中継のページの番号。 */
  port: number;
  /** この中継のページを、同じポートのほかのタブと見分ける識別子。 */
  relayId: string;
  /** メッセージを受ける origin の一覧。 */
  allowedOrigins: readonly string[];
  /** ツールのページの窓。 */
  parent: {
    postMessage: (message: unknown, targetOrigin: string, transfer?: Transferable[]) => void;
  };
  /** 内側のプレビューの iframe。 */
  frame: HTMLIFrameElement;
  /** 中継のページの message を受ける先。 */
  page: Pick<Window, "addEventListener">;
  /** Service Worker からの message を受ける先。 */
  workers: Pick<ServiceWorkerContainer, "addEventListener" | "startMessages">;
  /** Service Worker が有効になったら解決する。 */
  activated: Promise<void>;
};

/**
 * 中継のページを動かす。message の受信は、呼び出しの中で同期に登録する。
 *
 * `preview:open` の URL は、Service Worker が有効になるまで保持してから内側の iframe に設定する。
 * 窓のメッセージは、一覧の origin の `parent` と、内側の iframe の窓からのものだけを受ける。
 * Service Worker が知らせたクライアントの ID は、Service Worker が止まっても答えられるように覚える。
 *
 * @param deps ブラウザの機能
 */
export function startRelay(deps: RelayDeps): void {
  const { frame, parent } = deps;
  let toolOrigin: string | undefined;
  let requested: string | undefined;
  let isActive = false;
  let isNavigated = false;
  const claimed = new Set<string>();

  const claim = (data: unknown) => {
    for (const id of clientIdsOf(data)) claimed.add(id);
    for (const id of claimed) {
      if (claimed.size <= MAX_CLAIMED_CLIENTS) return;
      claimed.delete(id);
    }
  };

  const navigate = () => {
    if (!isActive || requested === undefined) return;
    isNavigated = true;
    frame.src = requested;
    requested = undefined;
  };

  const openUrl = (data: unknown): string | undefined => {
    if (typeof data !== "object" || data === null || !("url" in data)) return undefined;
    if (typeof data.url !== "string" || !URL.canParse(data.url)) return undefined;
    const url = new URL(data.url);
    if (url.origin !== deps.origin) return undefined;
    return splitScopedPath(url.pathname)?.port === deps.port ? url.href : undefined;
  };

  const receiveFromTool = ({ origin, data }: MessageEvent<unknown>) => {
    const isAllowed =
      toolOrigin === undefined ? deps.allowedOrigins.includes(origin) : origin === toolOrigin;
    if (!isAllowed || messageType(data) !== "preview:open") return;
    const url = openUrl(data);
    if (url === undefined) return;
    toolOrigin = origin;
    requested = url;
    navigate();
  };

  const receiveFromPreview = ({ origin, data, ports }: MessageEvent<unknown>) => {
    if (origin !== deps.origin || toolOrigin === undefined) return;
    const type = messageType(data);
    if (type === CONSOLE_MESSAGE) parent.postMessage(data, toolOrigin);
    if (type === "preview:ws-open") parent.postMessage(data, toolOrigin, [...ports]);
  };

  deps.page.addEventListener("message", (event) => {
    if (event.source === parent) receiveFromTool(event);
    else if (event.source !== null && event.source === frame.contentWindow) {
      receiveFromPreview(event);
    }
  });

  frame.addEventListener("load", () => {
    // constraint: src を持たない iframe も load を起こすので、URL を設定する前の load は知らせない(出典: https://html.spec.whatwg.org/multipage/iframe-embed-object.html)
    if (!isNavigated || toolOrigin === undefined) return;
    parent.postMessage({ type: "preview:loaded" }, toolOrigin);
  });

  deps.workers.addEventListener("message", ({ data, ports }: MessageEvent<unknown>) => {
    if (messageType(data) === WHO_MESSAGE) {
      const identity: RelayIdentity = {
        relayId: deps.relayId,
        href: frameHref(frame),
        clientIds: [...claimed],
      };
      ports[0]?.postMessage(identity);
      return;
    }
    if (messageType(data) === CLAIM_MESSAGE) claim(data);
    if (messageType(data) !== "preview:request" || toolOrigin === undefined) return;
    parent.postMessage(data, toolOrigin, [...ports, ...bodyOf(data)]);
  });
  deps.workers.startMessages();

  void deps.activated.then(() => {
    isActive = true;
    navigate();
  });
}

/** CLAIM_MESSAGE のクライアントの ID。形が違うときは空にする。 */
function clientIdsOf(data: unknown): string[] {
  if (typeof data !== "object" || data === null || !("clientIds" in data)) return [];
  const { clientIds } = data;
  return Array.isArray(clientIds) ? clientIds.filter((id) => typeof id === "string") : [];
}

/** 要求の本文。複製せずに親へ移すために、Transferable の一覧に入れる。 */
function bodyOf(data: unknown): ArrayBuffer[] {
  if (typeof data !== "object" || data === null || !("body" in data)) return [];
  return data.body instanceof ArrayBuffer ? [data.body] : [];
}

/** 内側の iframe の今の URL。別の origin のページに遷移したときは読めないので、空の文字にする。 */
function frameHref(frame: HTMLIFrameElement): string {
  try {
    return frame.contentWindow?.location.href ?? "";
  } catch {
    return "";
  }
}
