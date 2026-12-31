/** 中継のページからの要求を、仮想マシンの中のサーバーへ渡す。メッセージの形は apps/preview の protocol.ts と同じである。 */
import { createCookieJar } from "./cookie-jar";
import { guestError, type HeaderPair, isGuestError, requestGuest } from "./http-client";
import { scopeLocation } from "./preview-location";
import type { Vm } from "./vm";
import { openWebSocket } from "./websocket";

// constraint: WebSocket の終了コードである(出典: https://www.rfc-editor.org/rfc/rfc6455#section-7.4.1)
const NORMAL_CLOSURE = 1000;
const GOING_AWAY = 1001;

// constraint: Service Worker が返事を待つ時間と同じで、長くすると 504 の後も接続が残る(出典: https://github.com/Fukuemon/fukuemon.dev/tree/develop/apps/preview)
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_BODY_BYTES = 67_108_864;
// constraint: ブラウザが Location をたどる状態である(出典: https://fetch.spec.whatwg.org/#redirect-status)
const MOVED_PERMANENTLY = 301;
const FOUND = 302;
const SEE_OTHER = 303;
const TEMPORARY_REDIRECT = 307;
const PERMANENT_REDIRECT = 308;
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([
  MOVED_PERMANENTLY,
  FOUND,
  SEE_OTHER,
  TEMPORARY_REDIRECT,
  PERMANENT_REDIRECT,
]);
const DECOMPRESSIONS: ReadonlyMap<string, CompressionFormat> = new Map([
  ["gzip", "gzip"],
  ["x-gzip", "gzip"],
  ["deflate", "deflate"],
]);
const REMOVED_HEADERS: ReadonlySet<string> = new Set([
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "set-cookie",
  "set-cookie2",
]);

const isHeaders = (value: unknown): value is HeaderPair[] =>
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

/**
 * HTML の先頭側の insertionPoint の位置に、コンソールを記録するスクリプトを入れる。
 *
 * @param html - 元の HTML 文字列
 * @param script - `<script>` 要素の中身として埋め込む JavaScript 文字列
 * @returns スクリプトを差し込んだ HTML 文字列
 */
export function injectScript(html: string, script: string): string {
  const at = insertionPoint(html);
  return `${html.slice(0, at)}<script>${script}</script>${html.slice(at)}`;
}

/** 上限まで読む。超えたときは、途中までの本文を返さずに失敗する。 */
async function readLimited(body: ReadableStream<Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw guestError("応答が大きすぎる");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/** Content-Encoding を展開する。上限は、展開した後の大きさに当てる。 */
async function decode(bytes: Uint8Array<ArrayBuffer>, encoding: string) {
  const coding = encoding.trim().toLowerCase();
  if (bytes.length === 0 || coding === "" || coding === "identity") return bytes;
  const format = DECOMPRESSIONS.get(coding);
  if (format === undefined) throw guestError("対応していない Content-Encoding");
  const expanded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  return readLimited(expanded).catch((error: unknown) => {
    throw isGuestError(error) ? error : guestError("圧縮された応答を展開できない");
  });
}

function readRequest(data: object) {
  if (!("path" in data) || !isLocalPath(data.path)) throw guestError("path の形が違う");
  if (!("method" in data) || typeof data.method !== "string") {
    throw guestError("method の形が違う");
  }
  if (!("headers" in data) || !isHeaders(data.headers)) throw guestError("headers の形が違う");
  const body = "body" in data && data.body instanceof ArrayBuffer ? data.body : null;
  return { path: data.path, method: data.method, headers: data.headers, body };
}

type Relay = { vm: Vm; jar: ReturnType<typeof createCookieJar>; consoleScript: string };

async function respond(
  { vm, jar, consoleScript }: Relay,
  port: number,
  data: object,
  signal: AbortSignal,
) {
  const request = readRequest(data);
  // constraint: Cookie のパスは、ゲストが受け取る解決した後のパスと比べる(出典: https://www.rfc-editor.org/rfc/rfc6265#section-5.1.4)
  const { pathname } = new URL(`http://127.0.0.1:${port}${request.path}`);
  const response = await requestGuest(
    vm,
    port,
    { ...request, cookie: jar.headerFor(pathname) },
    signal,
  );
  signal.throwIfAborted();
  jar.store(pathname, response.setCookies);
  const headers: HeaderPair[] = response.headers.map(([name, value]) =>
    name === "location" && REDIRECT_STATUSES.has(response.status)
      ? [name, scopeLocation(value, port)]
      : [name, value],
  );
  const header = (wanted: string) => headers.find(([name]) => name === wanted)?.[1];
  let content =
    response.body === null
      ? null
      : await decode(await readLimited(response.body), header("content-encoding") ?? "");
  // constraint: 画面の遷移でない要求の HTML は、ページが断片として読むので、書き換えない
  const navigate = "navigate" in data && data.navigate === true;
  if (content !== null && navigate && isUtf8Html(header("content-type") ?? null)) {
    content = new TextEncoder().encode(
      injectScript(new TextDecoder().decode(content), consoleScript),
    );
  }
  return {
    status: response.status,
    statusText: response.statusText,
    headers: headers.filter(([name]) => !REMOVED_HEADERS.has(name)),
    body: content === null ? null : content.buffer,
  };
}

const TIMED_OUT = Symbol("timed out");

/**
 * 1 つの要求に返事をする。期限が来たときは返事をせず、接続だけを閉じる。
 * 失敗の文は固定で、応答のヘッダの値を含めない。
 */
async function reply(
  relay: Relay,
  frame: Frame,
  data: object,
  channel: MessagePort,
): Promise<void> {
  // constraint: 読み込みの知らせで navigation は新しくなるので、要求を始めた時の参照に成否を書く
  const navigation = "navigate" in data && data.navigate === true ? frame.navigation : undefined;
  if (navigation) navigation.pending += 1;
  const controller = new AbortController();
  frame.requests.add(controller);
  const timer = setTimeout(() => controller.abort(TIMED_OUT), REQUEST_TIMEOUT_MS);
  try {
    const response = await respond(relay, frame.port, data, controller.signal);
    if (navigation && !REDIRECT_STATUSES.has(response.status)) navigation.page = true;
    channel.postMessage(response, response.body === null ? [] : [response.body]);
  } catch (error) {
    if (navigation) navigation.failed = true;
    if (controller.signal.reason === TIMED_OUT) return;
    const text = isGuestError(error) ? String(error) : "Error: ゲストの応答を受け取れない";
    channel.postMessage({ error: text });
  } finally {
    clearTimeout(timer);
    frame.requests.delete(controller);
    if (navigation) navigation.pending -= 1;
  }
}

/** 1 つの WebSocket の接続。loads は、開くまでに届いた preview:loaded の数である。 */
type Connection = { loads: number; closed: boolean; close?: () => void };

/** attachPreview で登録した窓。 */
type Frame = {
  port: number;
  loads: number;
  connections: Set<Connection>;
  /** 返事をしていない要求。 */
  requests: Set<AbortController>;
  /** 前の読み込みの知らせの後の、画面の遷移の要求の成否。page は、転送でない応答を返したことである。 */
  navigation: Navigation;
  onLoadFailed: (() => void) | undefined;
};

type Navigation = { pending: number; failed: boolean; page: boolean };

const newNavigation = (): Navigation => ({ pending: 0, failed: false, page: false });

/**
 * 読み込みの知らせを受けたときに、画面の遷移の失敗を登録した先へ伝える。
 * 返事をしていない要求が残るのは、Service Worker の 504 が、こちらの期限より先に届いたときである。
 * page を優先するのは、ページの中の iframe の失敗を、ページの失敗にしないためである。
 */
const settleNavigation = (frame: Frame) => {
  const { page, failed, pending } = frame.navigation;
  frame.navigation = newNavigation();
  if (!page && (failed || pending > 0)) frame.onLoadFailed?.();
};

const closeConnection = (frame: Frame, connection: Connection) => {
  frame.connections.delete(connection);
  connection.closed = true;
  connection.close?.();
};

/** 開いている接続を閉じ、返事をしていない要求を中断する。 */
const closeAll = (frame: Frame) => {
  for (const connection of frame.connections) closeConnection(frame, connection);
  for (const controller of frame.requests) controller.abort(guestError("要求を中断した"));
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
  onLoadFailed: (() => void) | undefined,
) {
  const frame = frames.get(contentWindow) ?? {
    port,
    loads: 0,
    connections: new Set(),
    requests: new Set(),
    navigation: newNavigation(),
    onLoadFailed,
  };
  frame.port = port;
  frame.onLoadFailed = onLoadFailed;
  frames.set(contentWindow, frame);
  return () => {
    closeAll(frame);
    frames.delete(contentWindow);
  };
}

/** 返事の口を持つメッセージのうち、要求と WebSocket に応じる。どちらでもないときは false を返す。 */
function answer(
  relay: Relay,
  frame: Frame,
  data: object & { type: unknown },
  channel: MessagePort,
): boolean {
  if (data.type === "preview:request") {
    void reply(relay, frame, data, channel);
    return true;
  }
  if (data.type !== "preview:ws-open") return false;
  bridgeSocket(relay.vm, frame, data, channel).catch(() =>
    channel.postMessage({ type: "close", code: 1006, reason: "" }),
  );
  return true;
}

/** 中継のページの message を受ける関数を作る。窓と origin の両方が一致するメッセージだけを扱う。 */
function createReceiver(options: {
  relay: Relay;
  previewOrigin: string;
  frames: ReadonlyMap<unknown, Frame>;
  listeners: ReadonlySet<(message: unknown, port: number) => void>;
}) {
  const { relay, previewOrigin, frames, listeners } = options;
  const deliver = (frame: Frame, data: unknown, channel: MessagePort | undefined) => {
    if (typeof data !== "object" || data === null || !("type" in data)) return;
    if (data.type === "preview:loaded") {
      closePreviousPage(frame);
      // constraint: この受信は起動時に登録するので、ツールの側の受信より先に動く。onLoadFailed は、ツールが同じ知らせを受ける前に呼ばれる
      settleNavigation(frame);
    }
    if (channel && answer(relay, frame, data, channel)) return;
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
 *
 * @param options - 仮想マシン、プレビューの origin、HTML に差し込むコンソール記録スクリプト、message 受信先
 * @returns 窓の登録（`attachPreview`）、メッセージ購読（`subscribe`）、破棄（`dispose`）を持つ中継器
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
  // constraint: Cookie はこの変数にだけ持ち、document.cookie にも保存の API にも書かない
  const jar = createCookieJar({
    hosts: ["localhost", "127.0.0.1", new URL(previewOrigin).hostname],
  });
  const relay = { vm, jar, consoleScript };
  const receive = createReceiver({ relay, previewOrigin, frames, listeners });
  target.addEventListener("message", receive);
  return {
    attachPreview: (port: number, contentWindow: MessageEventSource, onLoadFailed?: () => void) =>
      register(frames, port, contentWindow, onLoadFailed),
    subscribe: (onMessage: (message: unknown, port: number) => void) => {
      listeners.add(onMessage);
      return () => void listeners.delete(onMessage);
    },
    dispose: () => {
      target.removeEventListener("message", receive);
      for (const frame of frames.values()) closeAll(frame);
      frames.clear();
      jar.clear();
    },
  };
}
