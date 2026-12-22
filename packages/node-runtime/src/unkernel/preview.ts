/** 中継のページからの要求を、仮想マシンの中のサーバーへ渡す。メッセージの形は apps/preview の protocol.ts と同じである。 */
import type { Vm } from "./vm";
import { openWebSocket } from "./websocket";

type Headers = [string, string][];

const isHeaders = (value: unknown): value is Headers =>
  Array.isArray(value) &&
  value.every(
    (entry) => Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string",
  );

const isLocalPath = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("/");

/** HTML の応答の head の先頭に、コンソールを記録するスクリプトを入れる。 */
export function injectScript(html: string, script: string): string {
  const tag = `<script>${script}</script>`;
  const head = /<head[^>]*>/i.exec(html);
  if (head === null) return `${tag}${html}`;
  const at = head.index + head[0].length;
  return `${html.slice(0, at)}${tag}${html.slice(at)}`;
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
  const isHtml = response.headers.get("content-type")?.includes("text/html") === true;
  const content =
    response.body === null
      ? null
      : isHtml
        ? new TextEncoder().encode(injectScript(await response.text(), script)).buffer
        : await response.arrayBuffer();
  return { status: response.status, statusText: response.statusText, headers, body: content };
}

async function bridgeSocket(vm: Vm, port: number, data: object, channel: MessagePort) {
  const path = "path" in data && isLocalPath(data.path) ? data.path : "/";
  const protocols =
    "protocols" in data && Array.isArray(data.protocols)
      ? data.protocols.filter((value) => typeof value === "string")
      : [];
  const socket = openWebSocket(
    await vm.connect(port),
    { host: `localhost:${port}`, path, protocols },
    {
      onOpen: (protocol) => channel.postMessage({ type: "open", protocol }),
      onMessage: (message) => channel.postMessage({ type: "message", data: message }),
      onClose: (code, reason) => channel.postMessage({ type: "close", code, reason }),
    },
  );
  channel.addEventListener("message", ({ data: command }: MessageEvent<unknown>) => {
    if (typeof command !== "object" || command === null || !("type" in command)) return;
    if (command.type === "send" && "data" in command) {
      const { data: payload } = command;
      if (typeof payload === "string" || payload instanceof ArrayBuffer) socket.send(payload);
    }
    if (command.type === "close") {
      const code = "code" in command && typeof command.code === "number" ? command.code : 1000;
      const reason =
        "reason" in command && typeof command.reason === "string" ? command.reason : "";
      socket.close(code, reason);
    }
  });
  channel.start();
}

/** 返事の口を持つメッセージのうち、要求と WebSocket に応じる。どちらでもないときは false を返す。 */
function answer(
  vm: Vm,
  port: number,
  data: object & { type: unknown },
  script: string,
  channel: MessagePort,
): boolean {
  if (data.type === "preview:request") {
    respond(vm, port, data, script).then(
      (response) => channel.postMessage(response, response.body === null ? [] : [response.body]),
      (error: unknown) => channel.postMessage({ error: String(error) }),
    );
    return true;
  }
  if (data.type !== "preview:ws-open") return false;
  bridgeSocket(vm, port, data, channel).catch(() =>
    channel.postMessage({ type: "close", code: 1006, reason: "" }),
  );
  return true;
}

/**
 * attachPreview で登録した中継のページの窓ごとに、要求、WebSocket、コンソールの記録を受ける。
 * 窓と origin の両方が一致するメッセージだけを扱う。
 */
export function createPreviewRelay(options: {
  vm: Vm;
  previewOrigin: string;
  consoleScript: string;
  target?: Pick<EventTarget, "addEventListener" | "removeEventListener">;
}) {
  const { vm, previewOrigin, consoleScript, target = globalThis } = options;
  const frames = new Map<Window, number>();
  const listeners = new Set<(message: unknown, port: number) => void>();
  const receive = (event: Event) => {
    if (!(event instanceof MessageEvent) || event.origin !== previewOrigin) return;
    const source: unknown = event.source;
    const port = [...frames].find(([frame]) => frame === source)?.[1];
    const data: unknown = event.data;
    if (port === undefined || typeof data !== "object" || data === null || !("type" in data)) {
      return;
    }
    const channel = event.ports[0];
    if (!channel || !answer(vm, port, data, consoleScript, channel)) {
      for (const listener of listeners) listener(data, port);
    }
  };
  target.addEventListener("message", receive);
  return {
    attachPreview: (port: number, contentWindow: Window) => {
      frames.set(contentWindow, port);
      return () => void frames.delete(contentWindow);
    },
    subscribe: (onMessage: (message: unknown, port: number) => void) => {
      listeners.add(onMessage);
      return () => void listeners.delete(onMessage);
    },
    dispose: () => {
      target.removeEventListener("message", receive);
      frames.clear();
    },
  };
}
