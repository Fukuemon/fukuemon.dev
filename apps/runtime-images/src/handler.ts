import { addPreflightHeaders, corsHeaders } from "./cors";
import {
  formatLastModified,
  matchesIfNoneMatch,
  matchesIfRange,
  parseSimpleRange,
  resolveRange,
  toStrongEtag,
  type RangeResult,
  type SimpleRange,
} from "./http";
import type { Env, R2ObjectMeta, R2ObjectResult } from "./r2";
import { resolveRoute, type Route } from "./route";

const HTTP_OK = 200;
const HTTP_PARTIAL_CONTENT = 206;

const ALLOW = "GET, HEAD, OPTIONS";

type DirectGetCheck =
  | { readonly kind: "fallback" }
  | { readonly kind: "direct"; readonly range: SimpleRange | undefined };

/**
 * R2 のバケットのイメージを、`GET`、`HEAD`、`OPTIONS` で返す。
 *
 * 不変オブジェクトへの条件ヘッダ無し・単純 Range（または全範囲）の `GET` は、事前 `head` を省き R2 の `get` 1 往復で返す。
 * それ以外は事前 `head` で条件と範囲を Worker が判定し、R2 には決めた範囲だけを `get` で頼む。
 * 返す状態は、200、206、304、416、204（preflight）、400（危険なパス）、404、405、
 * 本文を読む間にオブジェクトが入れ替わったときの 503 である。
 */
export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const cors = corsHeaders(request.headers.get("Origin"), env.ALLOWED_ORIGIN);
  const { method } = request;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    cors.set("Allow", ALLOW);
    return new Response(null, { status: 405, headers: cors });
  }
  const resolved = resolveRoute(request.url);
  if (resolved.kind === "bad") return new Response(null, { status: 400, headers: cors });
  if (resolved.kind === "none") return new Response(null, { status: 404, headers: cors });
  if (method === "OPTIONS") {
    addPreflightHeaders(cors, request.headers.get("Origin"), env.ALLOWED_ORIGIN);
    return new Response(null, { status: 204, headers: cors });
  }
  return serveObject(request, env, resolved.route, cors);
}

async function serveObject(
  request: Request,
  env: Env,
  route: Route,
  cors: Headers,
): Promise<Response> {
  const direct = canUseDirectGet(request, route);
  if (direct.kind === "direct") {
    return serveWithoutHead(request, env, route, cors, direct.range);
  }
  return serveWithHead(request, env, route, cors);
}

function canUseDirectGet(request: Request, route: Route): DirectGetCheck {
  if (request.method !== "GET" || !route.immutable) return { kind: "fallback" };
  if (request.headers.get("If-None-Match") !== null) return { kind: "fallback" };
  if (request.headers.get("If-Range") !== null) return { kind: "fallback" };
  const rangeHeader = request.headers.get("Range");
  if (rangeHeader === null) return { kind: "direct", range: undefined };
  const simple = parseSimpleRange(rangeHeader);
  if (simple === undefined) return { kind: "fallback" };
  return { kind: "direct", range: simple };
}

async function serveWithoutHead(
  request: Request,
  env: Env,
  route: Route,
  cors: Headers,
  range: SimpleRange | undefined,
): Promise<Response> {
  const getOptions =
    range === undefined
      ? undefined
      : {
          range:
            range.kind === "bounded"
              ? { offset: range.start, length: range.end - range.start + 1 }
              : { offset: range.start },
        };

  let object: R2ObjectResult | null;
  try {
    object = await env.IMAGES.get(route.key, getOptions);
  } catch {
    return serveWithHead(request, env, route, cors);
  }

  if (object === null) return new Response(null, { status: 404, headers: cors });

  const etag = toStrongEtag(object.httpEtag);
  if (range !== undefined && range.start >= object.size) {
    await cancelBody(object.body);
    const headers = objectHeaders(route, object, etag, cors);
    headers.set("Content-Range", `bytes */${object.size}`);
    return new Response(null, { status: 416, headers });
  }

  if (object.body === undefined) return serveWithHead(request, env, route, cors);

  const partial = range !== undefined;
  const actualEnd = partial
    ? range.kind === "bounded"
      ? Math.min(range.end, object.size - 1)
      : object.size - 1
    : object.size - 1;
  const length = partial ? actualEnd - range.start + 1 : object.size;
  const status = partial ? HTTP_PARTIAL_CONTENT : HTTP_OK;

  const headers = objectHeaders(route, object, etag, cors);
  headers.set("Content-Length", String(length));
  if (partial) headers.set("Content-Range", `bytes ${range.start}-${actualEnd}/${object.size}`);
  return new Response(object.body, init(status, headers));
}

async function cancelBody(body: ReadableStream<Uint8Array> | undefined): Promise<void> {
  if (body === undefined) return;
  try {
    await body.cancel();
  } catch {
    return;
  }
}

async function serveWithHead(
  request: Request,
  env: Env,
  route: Route,
  cors: Headers,
): Promise<Response> {
  const head = await env.IMAGES.head(route.key);
  if (head === null) return new Response(null, { status: 404, headers: cors });
  return respondFrom(request, env, route, cors, head, true);
}

/**
 * `head` の結果から応答を作る。`get` が `head` と食い違ったら、`head` から 1 回だけやり直す。
 *
 * constraint: head と get の間にオブジェクトが入れ替わると、ETag と本文が食い違う。onlyIf が合わないと R2 は本文を返さないので、食い違った応答を返さない。
 * 入れ替わりは `no-cache` の JSON だけに起きるので 1 回の取り直しで足り、2 回続けて衝突したら 503 で取り直させる。
 */
async function respondFrom(
  request: Request,
  env: Env,
  route: Route,
  cors: Headers,
  head: R2ObjectMeta,
  canRetry: boolean,
): Promise<Response> {
  const etag = toStrongEtag(head.httpEtag);
  const headers = objectHeaders(route, head, etag, cors);

  const ifNoneMatch = request.headers.get("If-None-Match");
  if (ifNoneMatch !== null && matchesIfNoneMatch(ifNoneMatch, etag)) {
    return new Response(null, { status: 304, headers });
  }

  const range = decideRange(request, head, etag);
  if (range.kind === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${head.size}`);
    return new Response(null, { status: 416, headers });
  }

  const partial = range.kind === "partial";
  const length = partial ? range.end - range.start + 1 : head.size;
  headers.set("Content-Length", String(length));
  if (partial) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${head.size}`);
  const status = partial ? HTTP_PARTIAL_CONTENT : HTTP_OK;

  if (request.method === "HEAD") return new Response(null, init(status, headers));

  const object = await env.IMAGES.get(route.key, {
    ...(partial ? { range: { offset: range.start, length } } : {}),
    onlyIf: { etagMatches: etag.replaceAll('"', "") },
  });
  if (object === null) return new Response(null, { status: 404, headers: cors });
  if (object.body === undefined || toStrongEtag(object.httpEtag) !== etag) {
    if (canRetry) {
      const retried = await env.IMAGES.head(route.key);
      if (retried === null) return new Response(null, { status: 404, headers: cors });
      return respondFrom(request, env, route, cors, retried, false);
    }
    return unavailable(cors);
  }
  return new Response(object.body, init(status, headers));
}

/** 入れ替わりが続いたときの 503。`cors` を複製し、`Vary: Origin` と CORS のヘッダを保つ。 */
function unavailable(cors: Headers): Response {
  const headers = new Headers(cors);
  headers.set("Retry-After", "1");
  headers.set("Cache-Control", "no-store");
  return new Response(null, { status: 503, headers });
}

/**
 * Workers の `Response` の初期値を作る。
 *
 * constraint: Workers は `Content-Encoding` を付けた応答の本文を、既定（automatic）で未圧縮として扱い、もう一度圧縮する。
 * R2 のカーネルは Brotli で圧縮済みなので、`Content-Encoding` があるときは manual を渡し、本文をそのまま返す。
 */
export function init(status: number, headers: Headers): ResponseInit & { encodeBody?: "manual" } {
  return headers.has("Content-Encoding")
    ? { status, headers, encodeBody: "manual" }
    : { status, headers };
}

function objectHeaders(route: Route, head: R2ObjectMeta, etag: string, cors: Headers): Headers {
  const headers = new Headers(cors);
  headers.set("Content-Type", route.contentType);
  headers.set("Cache-Control", route.cacheControl);
  headers.set("ETag", etag);
  headers.set("Last-Modified", formatLastModified(head.uploaded));
  headers.set("Accept-Ranges", "bytes");
  headers.set("X-Content-Type-Options", "nosniff");
  if (route.contentEncoding !== undefined) headers.set("Content-Encoding", route.contentEncoding);
  return headers;
}

function decideRange(request: Request, head: R2ObjectMeta, etag: string): RangeResult {
  const header = request.headers.get("Range");
  if (header === null) return { kind: "ignore" };
  const ifRange = request.headers.get("If-Range");
  if (ifRange !== null && !matchesIfRange(ifRange, etag, head.uploaded)) {
    return { kind: "ignore" };
  }
  return resolveRange(header, head.size);
}
