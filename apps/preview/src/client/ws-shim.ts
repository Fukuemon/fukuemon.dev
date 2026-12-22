import { messageType } from "../protocol";

/** 差し替えた WebSocket が使うブラウザの機能。 */
export type ShimDeps = {
  /** プレビューのページの origin。 */
  origin: string;
  /** プレビューのページの URL。相対の URL の基点にする。 */
  href: string;
  /** 中継のページの窓。 */
  parent: {
    postMessage: (message: unknown, targetOrigin: string, transfer: Transferable[]) => void;
  };
};

/** 差し替えた WebSocket。 */
export type RelayedSocket = EventTarget & {
  readonly url: string;
  readyState: number;
  protocol: string;
  binaryType: BinaryType;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: Event) => void) | null;
  send: (data: string | ArrayBuffer | ArrayBufferView | Blob) => void;
  close: (code?: number, reason?: string) => void;
};

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;
const ABNORMAL_CLOSURE = 1006;

/**
 * URL が、プレビューのサーバーへの接続かを判定する。
 *
 * @param url WebSocket に渡した URL
 * @param deps ページの origin と URL
 * @returns ゲストのパスとクエリ。別のホストへの接続は undefined
 * @example
 * guestPath("wss://preview.example.test/?token=a", deps);
 */
export function guestPath(
  url: string,
  deps: Pick<ShimDeps, "origin" | "href">,
): string | undefined {
  if (!URL.canParse(url, deps.href)) return undefined;
  const target = new URL(url, deps.href);
  if (target.host !== new URL(deps.origin).host) return undefined;
  const path = target.pathname.replace(/^\/__uk\/\d+(?=\/)/, "");
  return `${path}${target.search}`;
}

/**
 * WebSocket と同じ形で、メッセージを中継のページに渡すソケットを作る。
 *
 * @param url 呼び出し側が渡した URL
 * @param path ゲストのパスとクエリ
 * @param protocols サブプロトコル
 * @param deps ページの origin と、中継のページの窓
 * @returns 接続を始めたソケット
 * @example
 * createRelayedSocket("wss://preview.example.test/", "/", ["vite-hmr"], deps);
 */
function createRelayedSocket(
  url: string,
  path: string,
  protocols: readonly string[],
  deps: Pick<ShimDeps, "origin" | "parent">,
): RelayedSocket {
  const { port1, port2 } = new MessageChannel();
  const target = new EventTarget();
  const socket: RelayedSocket = Object.assign(target, {
    url,
    readyState: CONNECTING,
    protocol: "",
    binaryType: "blob" as const satisfies BinaryType,
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send: (data: string | ArrayBuffer | ArrayBufferView | Blob) => {
      if (socket.readyState === CONNECTING) {
        throw new DOMException("接続の前には送れない", "InvalidStateError");
      }
      if (socket.readyState !== OPEN) return;
      void toPayload(data).then((payload) => port1.postMessage({ type: "send", data: payload }));
    },
    close: (code?: number, reason?: string) => {
      if (socket.readyState === CLOSING || socket.readyState === CLOSED) return;
      socket.readyState = CLOSING;
      port1.postMessage({ type: "close", code, reason });
    },
  });

  const emit = (event: Event, handler: ((event: Event) => void) | null) => {
    handler?.call(socket, event);
    socket.dispatchEvent(event);
  };

  port1.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
    const type = messageType(data);
    if (type === "open") {
      socket.readyState = OPEN;
      socket.protocol = textOf(data, "protocol");
      emit(new Event("open"), socket.onopen);
    } else if (type === "message") {
      emit(new MessageEvent("message", { data: incoming(data, socket) }), socket.onmessage);
    } else if (type === "close") {
      socket.readyState = CLOSED;
      const code =
        typeof data === "object" && data !== null && "code" in data && typeof data.code === "number"
          ? data.code
          : ABNORMAL_CLOSURE;
      if (code === ABNORMAL_CLOSURE) emit(new Event("error"), socket.onerror);
      emit(new CloseEvent("close", { code, reason: textOf(data, "reason") }), socket.onclose);
      port1.close();
    }
  });
  port1.start();
  deps.parent.postMessage({ type: "preview:ws-open", path, protocols }, deps.origin, [port2]);
  return socket;
}

function textOf(data: unknown, key: "protocol" | "reason"): string {
  if (typeof data !== "object" || data === null) return "";
  const value: unknown = Reflect.get(data, key);
  return typeof value === "string" ? value : "";
}

function incoming(message: unknown, socket: RelayedSocket): unknown {
  if (typeof message !== "object" || message === null || !("data" in message)) return "";
  const { data } = message;
  if (typeof data === "string" || socket.binaryType === "arraybuffer") return data;
  return isArrayBuffer(data) ? new Blob([data]) : data;
}

const isArrayBuffer = (value: unknown): value is ArrayBuffer =>
  Object.prototype.toString.call(value) === "[object ArrayBuffer]";

async function toPayload(
  data: string | ArrayBuffer | ArrayBufferView | Blob,
): Promise<string | ArrayBuffer> {
  if (typeof data === "string" || data instanceof ArrayBuffer) return data;
  if (data instanceof Blob) return data.arrayBuffer();
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice().buffer;
}

/**
 * プレビューのサーバーへの接続だけを差し替える WebSocket を作る。ほかのホストへの接続は、元の WebSocket を使う。
 *
 * @param native ページの WebSocket
 * @param deps ページの origin と URL、中継のページの窓
 * @returns 差し替えた WebSocket のコンストラクタ。定数は元のものを引き継ぐ
 * @example
 * window.WebSocket = patchWebSocket(window.WebSocket, deps);
 */
export function patchWebSocket<T extends new (...args: never[]) => object>(
  native: T,
  deps: ShimDeps,
): T {
  return new Proxy(native, {
    construct(target, args: unknown[], newTarget): object {
      const [first, second] = args;
      const url = String(first);
      const path = guestPath(url, deps);
      if (path === undefined) return Reflect.construct(target, args, newTarget);
      const protocols = (Array.isArray(second) ? second : [second]).filter(
        (value) => typeof value === "string",
      );
      return createRelayedSocket(url, path, protocols, deps);
    },
  });
}
