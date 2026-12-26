/** DB の中継のプロセスとページが共有する、ワイヤプロトコルのメッセージを 1 行で運ぶ形式。ブラウザと実行環境の中の Node の両方で動くので、どちらかだけの API を使わない。 */

/** 中継のプロセスが、標準出力の行の先頭に付ける文字列。この文字列で始まらない行（標準入力のエコー）は、ページが捨てる。 */
export const RELAY_PREFIX = "@@fd:pg ";

/** 中継のプロセスとページの間の 1 行。c は、中継のプロセスが接続ごとに振る ID である。m は、メッセージのバイト列の base64 である。 */
export type RelayLine = { ready: true } | { c: string; m: string } | { c: string; close: true };

const SSL_REQUEST = 80_877_103;
const GSSENC_REQUEST = 80_877_104;
const CANCEL_REQUEST = 80_877_102;

const MAX_MESSAGE_LENGTH_BITS = 30;
/** 1 つのメッセージの長さの上限。PGlite の 1 回の要求に収まらない長さの値は、壊れたメッセージとして扱う。 */
const MAX_MESSAGE_LENGTH = 1 << MAX_MESSAGE_LENGTH_BITS;

// constraint: メッセージは種別の 1 バイトと長さの 4 バイトで始まり、起動のメッセージは種別を持たず長さとコードの 8 バイトで始まる(出典: https://www.postgresql.org/docs/current/protocol-message-formats.html)
const LENGTH_FIELD_BYTES = 4;
const TYPED_HEADER_BYTES = 1 + LENGTH_FIELD_BYTES;
const STARTUP_CODE_OFFSET = LENGTH_FIELD_BYTES;
const STARTUP_HEADER_BYTES = STARTUP_CODE_OFFSET + LENGTH_FIELD_BYTES;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * 1 行の JSON を、中継の行にする。形に合わない行は undefined を返す。
 *
 * @param text - `RELAY_PREFIX` と末尾の改行を除いた 1 行の文字列
 * @returns 解析した中継の行。形に合わないときは undefined
 */
export function parseRelayLine(text: string): RelayLine | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value)) return undefined;
    if (value["ready"] === true) return { ready: true };
    if (typeof value["c"] !== "string") return undefined;
    if (typeof value["m"] === "string") return { c: value["c"], m: value["m"] };
    if (value["close"] === true) return { c: value["c"], close: true };
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * 中継の行を、末尾に改行を付けた 1 行の JSON 文字列にする。
 *
 * @param line - 送る中継の行
 * @returns 末尾に `\n` を付けた JSON 文字列
 */
export const formatRelayLine = (line: RelayLine) => `${JSON.stringify(line)}\n`;

const CHUNK = 0x8000;

/**
 * バイト列を base64 文字列にする。大きい配列で引数上限を超えないよう、CHUNK 単位で文字列化する。
 *
 * @param bytes - 変換するバイト列
 * @returns base64 文字列
 */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  }
  return btoa(binary);
}

/**
 * base64 文字列をバイト列に戻す。
 *
 * @param text - base64 文字列
 * @returns 元のバイト列
 */
export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at);
  return bytes;
}

/**
 * `createMessageFramer` が切り出した Postgres ワイヤプロトコルの 1 件のイベント。
 * `message` は 1 つのメッセージ本体、`ssl-request` は SSLRequest または GSSENCRequest、
 * `cancel-request` は CancelRequest、`invalid` は長さが範囲外の壊れたメッセージを表す。
 */
export type FramedEvent =
  | { kind: "message"; bytes: Uint8Array }
  | { kind: "ssl-request" }
  | { kind: "cancel-request" }
  | { kind: "invalid" };

const concat = (a: Uint8Array, b: Uint8Array) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

/**
 * ソケットで届いた分を、ワイヤプロトコルの 1 つずつのメッセージに組み直す。途中までのメッセージは、次の分が届くまで持つ。
 * 開始のメッセージの前は、型の 1 バイトの無い形で読み、SSLRequest と GSSENCRequest と CancelRequest を見分ける。
 * 長さが壊れたメッセージは invalid を返し、その後の分を読まない。
 *
 * @returns 受信したバイト列の塊を受け取り、切り出せたイベントの配列を返す関数
 */
export function createMessageFramer() {
  let buffer = new Uint8Array();
  let started = false;
  let broken = false;
  return (chunk: Uint8Array): FramedEvent[] => {
    if (broken) return [];
    buffer = concat(buffer, chunk);
    const events: FramedEvent[] = [];
    for (;;) {
      const headerLength = started ? TYPED_HEADER_BYTES : STARTUP_HEADER_BYTES;
      if (buffer.length < headerLength) break;
      const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      const length = started ? 1 + view.getInt32(1) : view.getInt32(0);
      if (length < headerLength || length > MAX_MESSAGE_LENGTH) {
        broken = true;
        events.push({ kind: "invalid" });
        break;
      }
      if (buffer.length < length) break;
      const bytes = buffer.slice(0, length);
      buffer = buffer.slice(length);
      if (started) {
        events.push({ kind: "message", bytes });
        continue;
      }
      const code = view.getInt32(STARTUP_CODE_OFFSET);
      if (code === SSL_REQUEST || code === GSSENC_REQUEST) events.push({ kind: "ssl-request" });
      else if (code === CANCEL_REQUEST) events.push({ kind: "cancel-request" });
      else {
        started = true;
        events.push({ kind: "message", bytes });
      }
    }
    return events;
  };
}

/**
 * RELAY_PREFIX で始まる行だけを、中継の行にして onLine に渡す。RELAY_PREFIX で始まらない行と形に合わない行は捨てる。
 * 応答の行は数 MB になるので、届いた chunk だけで改行を探し、ためた分を毎回走査し直さない。
 *
 * @param onLine - 解析できた中継の行ごとに呼ぶ関数
 * @returns 標準出力の塊を受け取る関数
 */
export function createRelayLineReader(onLine: (line: RelayLine) => void) {
  let held: string[] = [];
  const emit = (raw: string) => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!text.startsWith(RELAY_PREFIX)) return;
    const line = parseRelayLine(text.slice(RELAY_PREFIX.length));
    if (line) onLine(line);
  };
  return (chunk: string) => {
    let start = 0;
    for (let end = chunk.indexOf("\n"); end !== -1; end = chunk.indexOf("\n", start)) {
      held.push(chunk.slice(start, end));
      const line = held.join("");
      held = [];
      emit(line);
      start = end + 1;
    }
    if (start < chunk.length) held.push(chunk.slice(start));
  };
}

const encoder = new TextEncoder();

/**
 * ErrorResponse のメッセージ。DB を読み込めないときに、pg がエラーとして読める形で返す。
 * 項目は、重大度（S と V）、SQLSTATE（C）、メッセージ（M）である。
 *
 * @param message - クライアントへ返すエラーの文
 * @param code - 5 文字の SQLSTATE コード。省くと接続失敗の `08006`
 * @returns Postgres ワイヤプロトコルの ErrorResponse バイト列
 */
export function errorResponse(message: string, code = "08006"): Uint8Array {
  const fields = [`SERROR`, `VERROR`, `C${code}`, `M${message}`];
  const body = encoder.encode(`${fields.join("\0")}\0\0`);
  const out = new Uint8Array(TYPED_HEADER_BYTES + body.length);
  out[0] = 0x45;
  new DataView(out.buffer).setInt32(1, LENGTH_FIELD_BYTES + body.length);
  out.set(body, TYPED_HEADER_BYTES);
  return out;
}
