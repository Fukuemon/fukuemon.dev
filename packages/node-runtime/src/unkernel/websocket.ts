/** vm.connect の TCP の接続の上で話す、WebSocket（RFC 6455）のクライアント。HMR の中継に使う範囲だけを持つ。 */
import type { VmSocket } from "./vm";

export type WebSocketEvents = {
  onOpen: (protocol: string) => void;
  onMessage: (data: string | ArrayBuffer) => void;
  onClose: (code: number, reason: string) => void;
};

const OPCODE = { continuation: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 } as const;
const NO_STATUS = 1005;
const ABNORMAL = 1006;
const MAX_SHORT = 65_535;

/** クライアントから送るフレーム。仕様に従い、中身をマスクする。 */
export function encodeFrame(opcode: number, payload: Uint8Array): Uint8Array {
  const length = payload.length;
  const extended = length < 126 ? 0 : length <= MAX_SHORT ? 2 : 8;
  const frame = new Uint8Array(2 + extended + 4 + length);
  const view = new DataView(frame.buffer);
  view.setUint8(0, 0x80 | opcode);
  view.setUint8(1, 0x80 | (extended === 0 ? length : extended === 2 ? 126 : 127));
  if (extended === 2) view.setUint16(2, length);
  if (extended === 8) view.setBigUint64(2, BigInt(length));
  const mask = crypto.getRandomValues(new Uint8Array(4));
  frame.set(mask, 2 + extended);
  payload.forEach((byte, index) => {
    frame[6 + extended + index] = byte ^ (mask[index % 4] ?? 0);
  });
  return frame;
}

type Frame = { fin: boolean; opcode: number; payload: Uint8Array; size: number };

/** 先頭の 1 フレームを読む。足りないときは undefined である。サーバーのフレームはマスクされない。 */
export function readFrame(buffer: Uint8Array): Frame | undefined {
  if (buffer.length < 2) return undefined;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const short = view.getUint8(1) & 0x7f;
  const header = short < 126 ? 2 : short === 126 ? 4 : 10;
  if (buffer.length < header) return undefined;
  const length =
    short < 126 ? short : short === 126 ? view.getUint16(2) : Number(view.getBigUint64(2));
  if (buffer.length < header + length) return undefined;
  return {
    fin: (view.getUint8(0) & 0x80) !== 0,
    opcode: view.getUint8(0) & 0x0f,
    payload: buffer.slice(header, header + length),
    size: header + length,
  };
}

const concat = (a: Uint8Array, b: Uint8Array) => {
  const joined = new Uint8Array(a.length + b.length);
  joined.set(a);
  joined.set(b, a.length);
  return joined;
};

const headerEnd = (buffer: Uint8Array) =>
  buffer.findIndex(
    (byte, i) =>
      byte === 13 && buffer[i + 1] === 10 && buffer[i + 2] === 13 && buffer[i + 3] === 10,
  );

// constraint: ハンドシェイクの応答の確認に使う固定の値(出典: https://www.rfc-editor.org/rfc/rfc6455#section-1.3)
const ACCEPT_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/** Sec-WebSocket-Key に対して、サーバーが Sec-WebSocket-Accept に返す値。 */
export async function acceptKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(key + ACCEPT_GUID));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

/** path と protocols に改行があるときは、接続を閉じて例外を投げる。ヘッダを足されないためである。 */
export function openWebSocket(
  socket: VmSocket,
  target: { host: string; path: string; protocols: readonly string[] },
  events: WebSocketEvents,
) {
  if ([target.path, ...target.protocols].some((value) => /[\r\n]/.test(value))) {
    void socket.close().catch(() => undefined);
    throw new Error("path か protocols に改行がある");
  }
  const writer = socket.writable.getWriter();
  const encoder = new TextEncoder();
  const write = (bytes: Uint8Array) => void writer.write(bytes).catch(() => undefined);
  let closed = false;
  const finish = (code: number, reason: string) => {
    if (closed) return;
    closed = true;
    void socket.close().catch(() => undefined);
    events.onClose(code, reason);
  };

  const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const protocols =
    target.protocols.length === 0
      ? ""
      : `Sec-WebSocket-Protocol: ${target.protocols.join(", ")}\r\n`;
  write(
    encoder.encode(
      `GET ${target.path} HTTP/1.1\r\nHost: ${target.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\n${protocols}\r\n`,
    ),
  );

  let buffer = new Uint8Array(0);
  let open = false;
  let message: { opcode: number; data: Uint8Array } = { opcode: 0, data: new Uint8Array(0) };
  const handle = ({ fin, opcode, payload }: Frame) => {
    if (closed) return undefined;
    if (opcode === OPCODE.ping) return write(encodeFrame(OPCODE.pong, payload));
    if (opcode === OPCODE.pong) return undefined;
    if (opcode === OPCODE.close) {
      write(encodeFrame(OPCODE.close, payload));
      const code = payload.length >= 2 ? new DataView(payload.buffer).getUint16(0) : NO_STATUS;
      return finish(code, new TextDecoder().decode(payload.slice(2)));
    }
    message =
      opcode === OPCODE.continuation
        ? { opcode: message.opcode, data: concat(message.data, payload) }
        : { opcode, data: payload };
    if (!fin) return undefined;
    return events.onMessage(
      message.opcode === OPCODE.text
        ? new TextDecoder().decode(message.data)
        : new Uint8Array(message.data).buffer,
    );
  };

  const receive = async () => {
    const reader = socket.readable.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return finish(ABNORMAL, "");
      buffer = concat(buffer, value);
      if (!open) {
        const end = headerEnd(buffer);
        if (end === -1) continue;
        const head = new TextDecoder().decode(buffer.slice(0, end));
        buffer = buffer.slice(end + 4);
        const accepted = /^sec-websocket-accept:\s*(.+)$/im.exec(head)?.[1]?.trim();
        if (!head.startsWith("HTTP/1.1 101") || accepted !== (await acceptKey(key))) {
          return finish(ABNORMAL, "");
        }
        if (closed) return undefined;
        open = true;
        events.onOpen(/^sec-websocket-protocol:\s*(.+)$/im.exec(head)?.[1]?.trim() ?? "");
      }
      for (let frame = readFrame(buffer); frame !== undefined; frame = readFrame(buffer)) {
        buffer = buffer.slice(frame.size);
        handle(frame);
      }
    }
  };
  void receive().catch(() => finish(ABNORMAL, ""));

  return {
    send: (data: string | ArrayBuffer) =>
      write(
        typeof data === "string"
          ? encodeFrame(OPCODE.text, encoder.encode(data))
          : encodeFrame(OPCODE.binary, new Uint8Array(data)),
      ),
    close: (code: number, reason: string) => {
      const body = encoder.encode(reason);
      const payload = new Uint8Array(2 + body.length);
      new DataView(payload.buffer).setUint16(0, code);
      payload.set(body, 2);
      write(encodeFrame(OPCODE.close, payload));
      finish(code, reason);
    },
  };
}
