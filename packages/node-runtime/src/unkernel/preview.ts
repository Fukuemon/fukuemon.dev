/** 中継のページからの要求を、仮想マシンの中のサーバーへ渡す。メッセージの形は apps/preview の protocol.ts と同じである。 */
import type { Vm } from "./vm";
import { openWebSocket } from "./websocket";

// constraint: WebSocket の終了コードである(出典: https://www.rfc-editor.org/rfc/rfc6455#section-7.4.1)
const NORMAL_CLOSURE = 1000;
const GOING_AWAY = 1001;

type Headers = [string, string][];

const isHeaders = (value: unknown): value is Headers =>
  Array.isArray(value) &&
  value.every(
    (entry) => Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string",
  );

const isLocalPath = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("/");

/** UTF-8 で読み直しても文字が変わらない HTML か。charset が無いものも含める。apps/preview の sw.ts と同じ判定である。 */
function isUtf8Html(contentType: string | null): boolean {
  const type = contentType?.toLowerCase() ?? "";
  const charset = /;\s*charset\s*=\s*"?([^";\s]*)/.exec(type)?.[1];
  return type.startsWith("text/html") && (charset === undefined || /^utf-?8$/.test(charset));
}

/**
 * `<head>` の直後、無ければ doctype の直後の位置。どちらも無ければ 0 である。
 * コメントの中の `<head>` と doctype は数えないので、同じ長さの空白に置き換えてから探す。
 */
function insertionPoint(html: string): number {
  const visible = html.replaceAll(/<!--[\s\S]*?(?:-->|$)/g, (comment) =>
    " ".repeat(comment.length),
  );
  const found = /<head(\s[^>]*)?>/i.exec(visible) ?? /^\s*<!doctype[^>]*>/i.exec(visible);
  return found === null ? 0 : found.index + found[0].length;
}

/** HTML の先頭側の insertionPoint の位置に、コンソールを記録するスクリプトを入れる。 */
export function injectScript(html: string, script: string): string {
  const at = insertionPoint(html);
  return `${html.slice(0, at)}<script>${script}</script>${html.slice(at)}`;
}

async function respond(vm: Vm, port: number, data: object, script: string) {
  if (!("path" in data) || !isLocalPath(data.path)) throw new Error("path の形が違う");
  if (!("method" in data) || typeof data.method !== "string") throw new Error("method の形が違う");
  if (!("headers" in data) || !isHeaders(data.headers)) throw new Error("headers の形が違う");
  const body = "body" in data && data.body instanceof ArrayBuffer ? data.body : null;
  const response = await vm.fetch(`http://127.0.0.1:${port}${data.path}`, {
    method: data.method,
    headers: data.headers,
    body,
    redirect: "manual",
  });
  const headers = [...response.headers].filter(
    ([name]) => !["content-length", "content-encoding", "transfer-encoding"].includes(name),
  );
  // constraint: 画面の遷移でない要求の HTML は、ページが断片として読むので、書き換えない
  const inject =
    "navigate" in data &&
    data.navigate === true &&
    isUtf8Html(response.headers.get("content-type"));
  const content =
    response.body === null
      ? null
      : inject
        ? new TextEncoder().encode(injectScript(await response.text(), script)).buffer
        : await response.arrayBuffer();
  return { status: response.status, statusText: response.statusText, headers, body: content };
}

/** 1 つの WebSocket の接続。loads は、開くまでに届いた preview:loaded の数である。 */
type Connection = { loads: number; closed: boolean; close?: () => void };

/** attachPreview で登録した窓。 */
type Frame = { port: number; loads: number; connections: Set<Connection> };

const closeConnection = (frame: Frame, connection: Connection) => {
  frame.connections.delete(connection);
  connection.closed = true;
  connection.close?.();
};

const closeAll = (frame: Frame) => {
  for (const connection of frame.connections) closeConnection(frame, connection);
};

/**
 * 内側のページの読み込みが完了したときに、前のページの接続を閉じる。
 * 読み込んだページは、完了の知らせより先に HMR の接続を開くので、前の知らせより後に開いた接続は残す。
 */
const closePreviousPage = (frame: Frame) => {
  for (const connection of frame.connections) {
    if (connection.loads < frame.loads) closeConnection(frame, connection);
  }
  frame.loads += 1;
};

async function openConnection(
  vm: Vm,
  frame: Frame,
  connection: Connection,
  data: object,
  channel: MessagePort,
) {
  const { port } = frame;
  const path = "path" in data && isLocalPath(data.path) ? data.path : "/";
  const protocols =
    "protocols" in data && Array.isArray(data.protocols)
      ? data.protocols.filter((value) => typeof value === "string")
      : [];
  const tcp = await vm.connect(port);
  // constraint: つないでいる間に閉じることになった接続は、ハンドシェイクを始めない
  if (connection.closed) {
    await tcp.close();
    return;
  }
  const socket = openWebSocket(
    tcp,
    { host: `localhost:${port}`, path, protocols },
    {
      onOpen: (protocol) => channel.postMessage({ type: "open", protocol }),
      onMessage: (message) => channel.postMessage({ type: "message", data: message }),
      onClose: (code, reason) => {
        frame.connections.delete(connection);
        channel.postMessage({ type: "close", code, reason });
      },
    },
  );
  connection.close = () => socket.close(GOING_AWAY, "");
  channel.addEventListener("message", ({ data: command }: MessageEvent<unknown>) => {
    if (typeof command !== "object" || command === null || !("type" in command)) return;
    if (command.type === "send" && "data" in command) {
      const { data: payload } = command;
      if (typeof payload === "string" || payload instanceof ArrayBuffer) socket.send(payload);
    }
    if (command.type === "close") {
      const code =
        "code" in command && typeof command.code === "number" ? command.code : NORMAL_CLOSURE;
      const reason =
        "reason" in command && typeof command.reason === "string" ? command.reason : "";
      socket.close(code, reason);
    }
  });
  channel.start();
}

/** 接続を窓に登録してつなぐ。つなげないときは、登録を外す。 */
async function bridgeSocket(vm: Vm, frame: Frame, data: object, channel: MessagePort) {
  const connection: Connection = { loads: frame.loads, closed: false };
  frame.connections.add(connection);
  try {
    await openConnection(vm, frame, connection, data, channel);
  } catch (error) {
    frame.connections.delete(connection);
    throw error;
  }
}

/** 窓を登録し、接続を閉じて登録を解除する関数を返す。 */
function register(
  frames: Map<MessageEventSource, Frame>,
  port: number,
  contentWindow: MessageEventSource,
) {
  const frame = frames.get(contentWindow) ?? { port, loads: 0, connections: new Set() };
  frame.port = port;
  frames.set(contentWindow, frame);
  return () => {
    closeAll(frame);
    frames.delete(contentWindow);
  };
}

/** 返事の口を持つメッセージのうち、要求と WebSocket に応じる。どちらでもないときは false を返す。 */
function answer(
  vm: Vm,
  frame: Frame,
  data: object & { type: unknown },
  script: string,
  channel: MessagePort,
): boolean {
  if (data.type === "preview:request") {
    respond(vm, frame.port, data, script).then(
      (response) => channel.postMessage(response, response.body === null ? [] : [response.body]),
      (error: unknown) => channel.postMessage({ error: String(error) }),
    );
    return true;
  }
  if (data.type !== "preview:ws-open") return false;
  bridgeSocket(vm, frame, data, channel).catch(() =>
    channel.postMessage({ type: "close", code: 1006, reason: "" }),
  );
  return true;
}

/** 中継のページの message を受ける関数を作る。窓と origin の両方が一致するメッセージだけを扱う。 */
function createReceiver(options: {
  vm: Vm;
  previewOrigin: string;
  consoleScript: string;
  frames: ReadonlyMap<unknown, Frame>;
  listeners: ReadonlySet<(message: unknown, port: number) => void>;
}) {
  const { vm, previewOrigin, consoleScript, frames, listeners } = options;
  const deliver = (frame: Frame, data: unknown, channel: MessagePort | undefined) => {
    if (typeof data !== "object" || data === null || !("type" in data)) return;
    if (data.type === "preview:loaded") closePreviousPage(frame);
    if (channel && answer(vm, frame, data, consoleScript, channel)) return;
    for (const listener of listeners) listener(data, frame.port);
  };
  return (event: Event) => {
    if (!(event instanceof MessageEvent) || event.origin !== previewOrigin) return;
    const frame = frames.get(event.source);
    if (frame) deliver(frame, event.data, event.ports[0]);
  };
}

/**
 * attachPreview で登録した中継のページの窓ごとに、要求、WebSocket、コンソールの記録を受ける。
 */
export function createPreviewRelay(options: {
  vm: Vm;
  previewOrigin: string;
  consoleScript: string;
  target?: Pick<EventTarget, "addEventListener" | "removeEventListener">;
}) {
  const { vm, previewOrigin, consoleScript, target = globalThis } = options;
  const frames = new Map<MessageEventSource, Frame>();
  const listeners = new Set<(message: unknown, port: number) => void>();
  const receive = createReceiver({ vm, previewOrigin, consoleScript, frames, listeners });
  target.addEventListener("message", receive);
  return {
    attachPreview: (port: number, contentWindow: MessageEventSource) =>
      register(frames, port, contentWindow),
    subscribe: (onMessage: (message: unknown, port: number) => void) => {
      listeners.add(onMessage);
      return () => void listeners.delete(onMessage);
    },
    dispose: () => {
      target.removeEventListener("message", receive);
      for (const frame of frames.values()) closeAll(frame);
      frames.clear();
    },
  };
}
