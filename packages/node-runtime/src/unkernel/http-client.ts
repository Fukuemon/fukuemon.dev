/**
 * ゲストのサーバーへ、仮想マシンの接続上の HTTP/1.1 で 1 つの要求を送る。
 * 解析は `fetchOver` に任せる。ブラウザの `Request` と `Response` は `Cookie` と `Set-Cookie` を落とすため、
 * `Cookie` の行は書き込むバイト列に追加し、`Set-Cookie` は読み込むバイト列の応答ヘッダから取り出す。
 * Cookie の中身は解釈しない。
 */
import type { Vm, VmStream } from "./vm";

/**
 * HTTP ヘッダの名前と値の組で、`HeadersInit` に渡すタプル配列の 1 要素と同じ形。同じ名前のヘッダを落とさずに複数要素で並べられる。
 * 要求と応答の `headers` は `fetchOver` の `Request`・`Response` を通るため、同じ名前のヘッダは `Headers` により 1 つに結合される。結合できない `Set-Cookie` は `GuestResponse.setCookies` で、禁止ヘッダの `Cookie` は `GuestRequest.cookie` で別に扱う。
 */
export type HeaderPair = [name: string, value: string];

/** `requestGuest` がゲストのサーバーへ送る HTTP/1.1 要求。 */
export type GuestRequest = {
  method: string;
  path: string;
  headers: readonly HeaderPair[];
  body: ArrayBuffer | null;
  /** Cookie のヘッダの値。無いときは undefined。 */
  cookie: string | undefined;
};

/** `requestGuest` がゲストのサーバーから受け取る HTTP 応答。 */
export type GuestResponse = {
  status: number;
  statusText: string;
  /** 名前は小文字。Set-Cookie と、接続ごとのヘッダを含まない。 */
  headers: HeaderPair[];
  /** Set-Cookie の値。届いた順で、1 件を 1 要素にする。 */
  setCookies: string[];
  body: ReadableStream<Uint8Array> | null;
};

const knownErrors = new WeakSet<Error>();

/**
 * プレビューの origin へ渡してよい固定の文の Error を作る。
 *
 * @param message - 応答やヘッダの値を含まない固定の文
 * @returns 作った Error
 * @example
 * throw guestError("path の形が違う");
 */
export function guestError(message: string): Error {
  const error = new Error(message);
  knownErrors.add(error);
  return error;
}

/**
 * `guestError` で作った Error かを調べる。
 *
 * @param error - 受けた値
 * @returns `guestError` で作った Error のとき true
 * @example
 * const text = isGuestError(error) ? String(error) : "Error: ゲストの応答を受け取れない";
 */
export const isGuestError = (error: unknown): error is Error =>
  error instanceof Error && knownErrors.has(error);

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const PATH = /^\/[\x21-\x7e]*$/;
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;
const FORBIDDEN_METHODS: ReadonlySet<string> = new Set(["connect", "trace", "track"]);

// constraint: Fetch の仕様の forbidden request-header の一覧である(出典: https://fetch.spec.whatwg.org/#forbidden-request-header)
const FORBIDDEN_HEADERS: ReadonlySet<string> = new Set([
  "accept-charset",
  "accept-encoding",
  "access-control-request-headers",
  "access-control-request-method",
  "connection",
  "content-length",
  "cookie",
  "cookie2",
  "date",
  "dnt",
  "expect",
  "host",
  "keep-alive",
  "origin",
  "referer",
  "set-cookie",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "via",
]);
const METHOD_OVERRIDE_HEADERS: ReadonlySet<string> = new Set([
  "x-http-method",
  "x-http-method-override",
  "x-method-override",
]);

function isForbiddenHeader([name, value]: HeaderPair): boolean {
  const lower = name.toLowerCase();
  if (FORBIDDEN_HEADERS.has(lower)) return true;
  if (lower.startsWith("proxy-") || lower.startsWith("sec-")) return true;
  return (
    METHOD_OVERRIDE_HEADERS.has(lower) &&
    value.split(",").some((method) => FORBIDDEN_METHODS.has(method.trim().toLowerCase()))
  );
}

function assertRequest({ method, path, headers, cookie }: GuestRequest): void {
  if (!TOKEN.test(method) || FORBIDDEN_METHODS.has(method.toLowerCase())) {
    throw guestError("method の形が違う");
  }
  if (!PATH.test(path) || path.includes("#")) throw guestError("path の形が違う");
  const invalid = headers.some(([name, value]) => !TOKEN.test(name) || !HEADER_VALUE.test(value));
  if (invalid || (cookie !== undefined && !HEADER_VALUE.test(cookie))) {
    throw guestError("headers の形が違う");
  }
}

const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const FIRST_FINAL_STATUS = 200;

const latin1 = (bytes: ArrayLike<number>) =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");

const latin1Bytes = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));

function concat(first: Uint8Array, second: Uint8Array): Uint8Array {
  const all = new Uint8Array(first.length + second.length);
  all.set(first);
  all.set(second, first.length);
  return all;
}

type Head = { setCookies: string[]; transferEncodings: string[] };

/**
 * 応答のステータス行とヘッダのコピーを読む。行の読み方は `fetchOver` にそろえる。
 * LF で行を終え、直前の CR を除く。ステータス行の前の空行と、1xx 応答のステータス行とヘッダを読み飛ばす。
 */
function createHeadReader() {
  const head: Head = { setCookies: [], transferEncodings: [] };
  let line: number[] = [];
  let status: number | undefined;
  let done = false;

  const readField = (text: string) => {
    const colon = text.indexOf(":");
    const name = text.slice(0, colon).toLowerCase();
    const value = text.slice(colon + 1).replaceAll(/^[\t ]+|[\t ]+$/g, "");
    if (name === "set-cookie") head.setCookies.push(value);
    if (name === "transfer-encoding") head.transferEncodings.push(value);
  };

  const endOfHead = () => {
    if (status !== undefined && status >= FIRST_FINAL_STATUS) {
      done = true;
      return;
    }
    status = undefined;
    head.setCookies.length = 0;
    head.transferEncodings.length = 0;
  };

  const readLine = (text: string) => {
    if (status !== undefined) return text === "" ? endOfHead() : readField(text);
    if (text !== "") status = Number(text.split(" ")[1]);
  };

  const push = (chunk: Uint8Array) => {
    for (const byte of chunk) {
      if (done) return;
      if (byte !== LINE_FEED) {
        line.push(byte);
        continue;
      }
      if (line.at(-1) === CARRIAGE_RETURN) line.pop();
      readLine(latin1(line));
      line = [];
    }
  };

  return { head, push };
}

const ignore = () => undefined;

/** 要求行の直後に `Cookie` の行を 1 回だけ足す `WritableStream` を作る。 */
function cookieWriter(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  cookie: string | undefined,
): WritableStream<Uint8Array> {
  let pending = cookie === undefined ? undefined : latin1Bytes(`Cookie: ${cookie}\r\n`);
  return new WritableStream<Uint8Array>({
    write: (chunk) => {
      const end = pending === undefined ? -1 : chunk.indexOf(LINE_FEED);
      if (pending === undefined || end < 0) return writer.write(chunk);
      const line = concat(chunk.subarray(0, end + 1), pending);
      pending = undefined;
      return writer.write(concat(line, chunk.subarray(end + 1)));
    },
    close: () => writer.close(),
    abort: (reason) => writer.abort(reason),
  });
}

/** 読んだバイト列をそのまま渡しながら、コピーを `tap` に渡す `ReadableStream` を作る。 */
function tappedReader(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  tap: (chunk: Uint8Array) => void,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>(
    {
      pull: async (controller) => {
        const { done, value } = await reader.read();
        if (done) return controller.close();
        tap(value);
        controller.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    },
    { highWaterMark: 0 },
  );
}

/**
 * 接続をラップする。中断したときは、書き込みの完了を待たずに元の接続を切る。
 */
function wrapSocket(
  socket: VmStream,
  request: GuestRequest,
  tap: (chunk: Uint8Array) => void,
  signal: AbortSignal,
): VmStream {
  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const cut = () => {
    writer.abort(signal.reason).catch(ignore);
    reader.cancel(signal.reason).catch(ignore);
  };
  signal.addEventListener("abort", cut, { once: true });
  return {
    readable: tappedReader(reader, tap),
    writable: cookieWriter(writer, request.cookie),
  };
}

/**
 * 1 つの要求を 1 本の接続で送り、応答のヘッダと本文を返す。
 *
 * @param vm - 接続と `fetchOver` を持つ仮想マシン
 * @param port - ゲストのサーバーのポート。1 から 65535
 * @param request - 送る要求。`cookie` と `accept-encoding` などの禁止ヘッダは受けた値を捨てる
 * @param signal - 中断の信号。中断すると、接続を切り、本文の読み出しも失敗する
 * @returns 応答。失敗するときは `guestError` か、`fetchOver` の例外を投げる
 * @example
 * const response = await requestGuest(vm, 3000, request, controller.signal);
 * @remarks `fetchOver` の例外の文は応答のヘッダの行を含むことがあるので、そのまま画面に出さない。
 */
export async function requestGuest(
  vm: Pick<Vm, "connect" | "fetchOver">,
  port: number,
  request: GuestRequest,
  signal: AbortSignal,
): Promise<GuestResponse> {
  assertRequest(request);
  const tap = createHeadReader();
  const connect = async (target: number, options: { signal?: AbortSignal }) => {
    const socket = await vm.connect(target, options).catch(() => {
      throw guestError("ゲストのポートに接続できない");
    });
    return wrapSocket(socket, request, tap.push, signal);
  };
  const response = await vm.fetchOver(connect, `http://127.0.0.1:${port}${request.path}`, {
    method: request.method,
    headers: request.headers.filter((header) => !isForbiddenHeader(header)),
    body: request.body,
    redirect: "manual",
    signal,
  });
  // constraint: fetchOver は、最後が chunked でない Transfer-Encoding も受け、chunked の前の符号は解かない(出典: https://github.com/pithings/unkernel)
  const codings = tap.head.transferEncodings.join(",").trim().toLowerCase();
  if (codings !== "" && codings !== "chunked") {
    await response.body?.cancel();
    throw guestError("対応していない Transfer-Encoding");
  }
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers].filter(
      ([name]) => name !== "set-cookie" && name !== "set-cookie2",
    ),
    setCookies: tap.head.setCookies,
    body: response.body,
  };
}
