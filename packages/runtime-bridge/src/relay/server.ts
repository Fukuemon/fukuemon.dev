import { rmSync } from "node:fs";
import { type Server, type Socket, createServer } from "node:net";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";

import {
  RELAY_PREFIX,
  type RelayLine,
  createMessageFramer,
  formatRelayLine,
  fromBase64,
  parseRelayLine,
  toBase64,
} from "./protocol";

/** SSL と GSSAPI の暗号化を断る応答の `N` */
const REFUSE_ENCRYPTION = 0x4e;

/** SSLRequest への応答。中継は TLS を使わないので、断る。 */
const NO_SSL = Uint8Array.of(REFUSE_ENCRYPTION);

/** 1 つの接続のメッセージを組み直し、接続の ID を付けた行で send に渡す。閉じたら close の行を渡す。 */
function relayConnection(socket: Socket, id: string, send: (line: RelayLine) => void) {
  const frame = createMessageFramer();
  socket.on("data", (chunk: Buffer) => {
    for (const event of frame(new Uint8Array(chunk))) {
      if (event.kind === "message") send({ c: id, m: toBase64(event.bytes) });
      else if (event.kind === "ssl-request") socket.write(NO_SSL);
      else if (event.kind === "invalid") socket.destroy();
    }
  });
  socket.on("error", () => undefined);
  socket.on("close", () => send({ c: id, close: true }));
}

/**
 * DB の中継。path の Unix ドメインソケットで待ち受け、接続ごとに ID を振る。
 * 受けたメッセージを 1 つずつ RELAY_PREFIX を付けた 1 行にして write に渡し、input の行で届いた応答を、その接続に書く。
 * SSLRequest には N を返し、CancelRequest はページに渡さない。待ち受けたら ready の行を書く。
 *
 * @param options - 待ち受けるソケットのパス、ページからの入力ストリーム、ページへの書き出し関数
 * @returns 待ち受けを始めた Unix ドメインソケットのサーバー
 */
export async function startRelay({
  path,
  input,
  write,
}: {
  path: string;
  input: Readable;
  write: (text: string) => void;
}): Promise<Server> {
  const sockets = new Map<string, Socket>();
  let nextId = 0;
  const send = (line: RelayLine) => write(`${RELAY_PREFIX}${formatRelayLine(line)}`);

  const server = createServer((socket) => {
    nextId += 1;
    const id = String(nextId);
    sockets.set(id, socket);
    relayConnection(socket, id, send);
    socket.on("close", () => sockets.delete(id));
  });

  createInterface({ input }).on("line", (text) => {
    const line = parseRelayLine(text);
    if (!line || "ready" in line) return;
    const socket = sockets.get(line.c);
    if (!socket) return;
    if ("m" in line) socket.write(fromBase64(line.m));
    else socket.destroy();
  });

  // constraint: 前の中継が残したソケットのファイルがあると、listen が EADDRINUSE で失敗する(出典: https://nodejs.org/api/net.html#identifying-paths-for-ipc-connections)
  rmSync(path, { force: true });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(path, () => {
      server.off("error", reject);
      resolve();
    });
  });
  send({ ready: true });
  return server;
}
