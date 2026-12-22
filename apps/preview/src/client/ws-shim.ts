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

/** `send` に渡せるデータ。 */
type Data = string | ArrayBuffer | ArrayBufferView | Blob;

/** 複製と文字列への変換を済ませた、送るデータ。 */
type Payload = string | ArrayBuffer | Blob;

/** 差し替えた WebSocket。 */
export type RelayedSocket = EventTarget & {
  readonly url: string;
  readyState: number;
  protocol: string;
  binaryType: BinaryType;
  readonly bufferedAmount: number;
  readonly CONNECTING: number;
  readonly OPEN: number;
  readonly CLOSING: number;
  readonly CLOSED: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: Event) => void) | null;
  send: (data: Data) => void;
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
  const outbox = createOutbox((message) => port1.postMessage(message));
  const fields = Object.assign(target, {
    url,
    readyState: CONNECTING,
    protocol: "",
    binaryType: "blob" as const satisfies BinaryType,
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    CONNECTING,
    OPEN,
    CLOSING,
    CLOSED,
    bufferedAmount: 0,
    send: (data: Data) => {
      if (socket.readyState === CONNECTING) {
        throw new DOMException("接続の前には送れない", "InvalidStateError");
      }
      const payload = data instanceof Blob ? data : snapshot(data);
      if (socket.readyState === OPEN) outbox.send(payload);
      else outbox.discard(payload);
    },
    close: (code?: number, reason?: string) => {
      if (socket.readyState === CLOSING || socket.readyState === CLOSED) return;
      socket.readyState = CLOSING;
      outbox.close(code, reason);
    },
  });
  const socket: RelayedSocket = Object.defineProperties(fields, {
    bufferedAmount: { get: outbox.bufferedAmount, enumerable: true },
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

/**
 * 呼び出しの後で呼び出し側が書き換えても送る内容が変わらないように、その場で複製する。
 * バイナリでない値は、WebSocket と同じく文字列にする。
 */
function snapshot(data: Exclude<Data, Blob>): string | ArrayBuffer {
  if (isArrayBuffer(data)) return data.slice(0);
  // constraint: send は型の外の値も文字列にして送る(出典: https://websockets.spec.whatwg.org/#dom-websocket-send)
  if (!ArrayBuffer.isView(data)) return String(data);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice().buffer;
}

function byteLength(data: Payload): number {
  if (typeof data === "string") return new TextEncoder().encode(data).byteLength;
  return data instanceof Blob ? data.size : data.byteLength;
}

/** `send` と `close` を呼んだ順に送る。`Blob` の変換を待つ間だけ、後の呼び出しを列に並べる。 */
function createOutbox(post: (message: unknown) => void) {
  let pending: Promise<void> | undefined;
  let buffered = 0;

  const enqueue = (task: () => Promise<void> | void) => {
    const next: Promise<void> = (pending ?? Promise.resolve())
      .then(task)
      .catch(() => undefined)
      .then(() => {
        if (pending === next) pending = undefined;
      });
    pending = next;
  };

  return {
    send: (payload: Payload) => {
      if (pending === undefined && !(payload instanceof Blob)) {
        post({ type: "send", data: payload });
        return;
      }
      const size = byteLength(payload);
      buffered += size;
      enqueue(async () => {
        try {
          post({
            type: "send",
            data: payload instanceof Blob ? await payload.arrayBuffer() : payload,
          });
        } finally {
          buffered -= size;
        }
      });
    },
    close: (code: number | undefined, reason: string | undefined) => {
      const task = () => post({ type: "close", code, reason });
      if (pending === undefined) task();
      else enqueue(task);
    },
    /** 閉じ始めた後の `send` は送らず、`bufferedAmount` にだけ足す。 */
    discard: (payload: Payload) => {
      buffered += byteLength(payload);
    },
    bufferedAmount: () => buffered,
  };
}

/**
 * プレビューのサーバーへの接続だけを差し替える WebSocket を作る。ほかのホストへの接続は、元の WebSocket を使う。
 *
 * @param native ページの WebSocket
 * @param deps ページの origin と URL、中継のページの窓
 * @returns 差し替えた WebSocket のコンストラクタ。定数は元のものを引き継ぎ、差し替えたソケットも `instanceof` に当たる
 * @example
 * window.WebSocket = patchWebSocket(window.WebSocket, deps);
 */
export function patchWebSocket<T extends new (...args: never[]) => object>(
  native: T,
  deps: ShimDeps,
): T {
  const relayed = new WeakSet<object>();
  // Reflect.construct の戻り値の型は any である。constructor が作る値はオブジェクトなので、型を object にする
  const construct: (target: Function, args: unknown[], newTarget: Function) => object =
    Reflect.construct;
  return new Proxy(native, {
    // constraint: WebSocket のアクセサは本物のインスタンス以外で例外になるので、prototype をつながずに instanceof を答える(出典: https://webidl.spec.whatwg.org/#dfn-attribute-getter)
    get(target, property, receiver): unknown {
      if (property !== Symbol.hasInstance) return Reflect.get(target, property, receiver);
      return (value: unknown) =>
        typeof value === "object" &&
        value !== null &&
        (relayed.has(value) || Function.prototype[Symbol.hasInstance].call(target, value));
    },
    construct(target, args: unknown[], newTarget): object {
      const [first, second] = args;
      const url = String(first);
      const path = guestPath(url, deps);
      if (path === undefined) return construct(target, args, newTarget);
      const protocols = (Array.isArray(second) ? second : [second]).filter(
        (value) => typeof value === "string",
      );
      const socket = createRelayedSocket(url, path, protocols, deps);
      relayed.add(socket);
      return socket;
    },
  });
}
