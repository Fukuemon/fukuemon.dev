/** vm.connect の TCP 接続上で通信する WebSocket（RFC 6455）クライアント。HMR の中継に使う範囲だけを持つ。 */
import type { VmSocket } from "./vm";

/** `openWebSocket` が接続の確立・メッセージ受信・終了時に呼ぶコールバック群。 */
export type WebSocketEvents = {
  onOpen: (protocol: string) => void;
  onMessage: (data: string | ArrayBuffer) => void;
  onClose: (code: number, reason: string) => void;
};

const OPCODE = { continuation: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 } as const;
const NO_STATUS = 1005;
const ABNORMAL = 1006;
const MAX_SHORT = 65_535;

// constraint: フレームの長さの欄、ビット、大きさは RFC 6455 が決めている(出典: https://www.rfc-editor.org/rfc/rfc6455#section-5.2)
const SHORT_LENGTH_MARK = 126;
const LONG_LENGTH_MARK = 127;
const BASE_HEADER_BYTES = 2;
const SHORT_EXTENDED_BYTES = 2;
const LONG_EXTENDED_BYTES = 8;
const SHORT_HEADER_BYTES = BASE_HEADER_BYTES + SHORT_EXTENDED_BYTES;
const LONG_HEADER_BYTES = BASE_HEADER_BYTES + LONG_EXTENDED_BYTES;
const MASK_BYTES = 4;
const FIN_BIT = 0x80;
const MASK_BIT = 0x80;
const OPCODE_BITS = 0x0f;
const LENGTH_BITS = 0x7f;
const CLOSE_CODE_BYTES = 2;
const NONCE_BYTES = 16;
const CARRIAGE_RETURN = 13;
const LINE_FEED = 10;
/** HTTP のヘッダーの終わりを示す CRLF CRLF */
const HEADER_END = [CARRIAGE_RETURN, LINE_FEED, CARRIAGE_RETURN, LINE_FEED];

/**
 * クライアントから送る WebSocket フレームを組み立てる。仕様に従い、中身をマスクする。
 *
 * @param opcode - RFC 6455 のオペコード（text=1、binary=2、close=8、pong=10 など）
 * @param payload - 送るペイロードのバイト列
 * @returns マスク済みの WebSocket フレームバイト列
 */
export function encodeFrame(opcode: number, payload: Uint8Array): Uint8Array {
  const length = payload.length;
  const extended =
    length < SHORT_LENGTH_MARK
      ? 0
      : length <= MAX_SHORT
        ? SHORT_EXTENDED_BYTES
        : LONG_EXTENDED_BYTES;
  const frame = new Uint8Array(BASE_HEADER_BYTES + extended + MASK_BYTES + length);
  const view = new DataView(frame.buffer);
  view.setUint8(0, FIN_BIT | opcode);
  const lengthMark = extended === SHORT_EXTENDED_BYTES ? SHORT_LENGTH_MARK : LONG_LENGTH_MARK;
  view.setUint8(1, MASK_BIT | (extended === 0 ? length : lengthMark));
  if (extended === SHORT_EXTENDED_BYTES) view.setUint16(BASE_HEADER_BYTES, length);
  if (extended === LONG_EXTENDED_BYTES) view.setBigUint64(BASE_HEADER_BYTES, BigInt(length));
  const mask = crypto.getRandomValues(new Uint8Array(MASK_BYTES));
  frame.set(mask, BASE_HEADER_BYTES + extended);
  payload.forEach((byte, index) => {
    frame[BASE_HEADER_BYTES + MASK_BYTES + extended + index] =
      byte ^ (mask[index % MASK_BYTES] ?? 0);
  });
  return frame;
}

type Frame = { fin: boolean; opcode: number; payload: Uint8Array; size: number };

/**
 * 先頭の 1 フレームを読む。1 フレームに満たないときは undefined を返す。サーバーのフレームはマスクされない。
 *
 * @param buffer - 受信済みのバイト列バッファ
 * @returns 切り出せたフレームと消費バイト数。1 フレームに満たないときは undefined
 */
export function readFrame(buffer: Uint8Array): Frame | undefined {
  if (buffer.length < BASE_HEADER_BYTES) return undefined;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const short = view.getUint8(1) & LENGTH_BITS;
  const header =
    short < SHORT_LENGTH_MARK
      ? BASE_HEADER_BYTES
      : short === SHORT_LENGTH_MARK
        ? SHORT_HEADER_BYTES
        : LONG_HEADER_BYTES;
  if (buffer.length < header) return undefined;
  const length =
    short < SHORT_LENGTH_MARK
      ? short
      : short === SHORT_LENGTH_MARK
        ? view.getUint16(BASE_HEADER_BYTES)
        : Number(view.getBigUint64(BASE_HEADER_BYTES));
  if (buffer.length < header + length) return undefined;
  return {
    fin: (view.getUint8(0) & FIN_BIT) !== 0,
    opcode: view.getUint8(0) & OPCODE_BITS,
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
  buffer.findIndex((_, i) => HEADER_END.every((code, offset) => buffer[i + offset] === code));

// constraint: ハンドシェイクの応答の確認に使う固定の値(出典: https://www.rfc-editor.org/rfc/rfc6455#section-1.3)
const ACCEPT_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/**
 * `Sec-WebSocket-Key` に対してサーバーが `Sec-WebSocket-Accept` に返す値を計算する。
 *
 * @param key - クライアントが送った `Sec-WebSocket-Key` の値
 * @returns 期待される `Sec-WebSocket-Accept` の base64 文字列
 */
export async function acceptKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(key + ACCEPT_GUID));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

/**
 * TCP ソケット上で WebSocket のハンドシェイクを始め、完了を待たずに送信と切断のハンドルを返す。確立は `onOpen` で知らせる。
 * 不正なヘッダを追加されないよう、`path` と `protocols` に改行があるときは接続を閉じて例外を投げる。
 *
 * @param socket - ゲストのサーバーへ接続済みの TCP ソケット
 * @param target - 接続先の `Host`・リクエストパス・サブプロトコル一覧
 * @param events - 確立・受信・切断のコールバック群
 * @returns データを送る `send` と、close のフレームを送り、応答を待たずに接続を閉じる `close` を持つハンドル
 * @throws {Error} `target.path` または `target.protocols` に改行文字が含まれるとき
 */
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

  const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(NONCE_BYTES))));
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
      const code =
        payload.length >= CLOSE_CODE_BYTES ? new DataView(payload.buffer).getUint16(0) : NO_STATUS;
      return finish(code, new TextDecoder().decode(payload.slice(CLOSE_CODE_BYTES)));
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
        buffer = buffer.slice(end + HEADER_END.length);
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
      const payload = new Uint8Array(CLOSE_CODE_BYTES + body.length);
      new DataView(payload.buffer).setUint16(0, code);
      payload.set(body, CLOSE_CODE_BYTES);
      write(encodeFrame(OPCODE.close, payload));
      finish(code, reason);
    },
  };
}
