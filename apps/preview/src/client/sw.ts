import {
  CLAIM_MESSAGE,
  messageType,
  relayPort,
  SERVICE_WORKER_PATH,
  splitScopedPath,
  WHO_MESSAGE,
  WS_SHIM_PATH,
  type HeaderList,
  type PreviewRequest,
  type PreviewResponse,
  type RelayClaim,
  type RelayIdentity,
} from "../protocol";

const HTTP_SWITCHING_PROTOCOLS = 101;
const HTTP_EARLY_HINTS = 103;
const HTTP_NO_CONTENT = 204;
const HTTP_RESET_CONTENT = 205;
const HTTP_NOT_MODIFIED = 304;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;
const HEADER_ENTRY_LENGTH = 2;

/** Service Worker のクライアントのうち、使う部分。 */
export type PreviewClient = {
  id: string;
  url: string;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
};

/** Service Worker が使うブラウザの機能。 */
export type ServiceWorkerDeps = {
  /** プレビューの origin。 */
  origin: string;
  /** origin の窓のクライアント。制御していない中継のページも含める。 */
  listWindows: () => Promise<readonly PreviewClient[]>;
  /** 識別子のクライアント。 */
  findClient: (id: string) => Promise<PreviewClient | undefined>;
  /** 応答を埋め込める祖先。`frame-ancestors` の値で、空白で区切る。 */
  frameAncestors: string;
  /** 中継のページの返事を待つ時間。 */
  identifyTimeoutMs: number;
  /** ツールのページの返事を待つ時間。 */
  responseTimeoutMs: number;
};

/** fetch のイベントから読む値。 */
export type FetchInput = {
  request: Pick<
    Request,
    "url" | "method" | "mode" | "destination" | "referrer" | "headers" | "arrayBuffer"
  >;
  clientId: string;
  resultingClientId: string;
};

/** クライアントがどのポートの、どの中継のページのものか。中継のページはクライアントの ID で指す。 */
type Route = { port: number; relayClientId: string };

/** 中継せずにネットワークから読むパス。Worker が配るスクリプトである。 */
const NETWORK_PATHS: ReadonlySet<string> = new Set([SERVICE_WORKER_PATH, WS_SHIM_PATH]);

/** 本文を持てない状態コード。 */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([
  HTTP_SWITCHING_PROTOCOLS,
  HTTP_EARLY_HINTS,
  HTTP_NO_CONTENT,
  HTTP_RESET_CONTENT,
  HTTP_NOT_MODIFIED,
]);

/**
 * プレビューの要求を、中継のページを通してツールのページに渡す処理を作る。
 *
 * ポートは、URL の `/__uk/<port>/`、要求したクライアント、Referer の順に決める。
 * 一度選んだ中継のページはクライアントごとに覚え、そのページが無くなったら 504 にする。
 * 覚えたクライアントの ID は中継のページにも知らせ、Service Worker が止まって忘れた後は、
 * その ID を持つと答えた中継のページに戻す。
 * 覚えていないクライアントの ID を持つ中継のページは、URL にポートがあればそのポートの中だけで探す。
 * 覚えていないクライアントの要求は、中継のページが 1 つなら尋ねずにそれに渡す。複数のときは、
 * Referer に `?r=` があればその識別子のページにだけ渡し、無ければ内側の iframe の URL が一致するもの、
 * どれも一致しなければ最後のものにする。
 * `iframe` 以外の遷移は 403 にし、全ての応答に `frame-ancestors` を足す。
 *
 * @param deps ブラウザの機能
 * @returns fetch のイベントを受ける関数。ネットワークに任せる要求では undefined を返す
 * @example
 * const handle = createPreviewFetch(deps);
 * const response = handle(event);
 * if (response !== undefined) event.respondWith(response);
 */
export function createPreviewFetch(
  deps: ServiceWorkerDeps,
): (input: FetchInput) => Promise<Response> | undefined {
  const routes = new Map<string, Route>();

  return (input) => {
    const url = new URL(input.request.url);
    const isRelayed = url.origin === deps.origin && !NETWORK_PATHS.has(url.pathname);

    return isRelayed ? forward(deps, routes, input, url) : undefined;
  };
}

async function forward(
  deps: ServiceWorkerDeps,
  routes: Map<string, Route>,
  input: FetchInput,
  url: URL,
): Promise<Response> {
  const { mode, destination } = input.request;
  // constraint: iframe の中の遷移の destination は iframe で、タブで開いた遷移は document になる(出典: https://fetch.spec.whatwg.org/#concept-request-destination)
  const isTopLevel = mode === "navigate" && destination !== "iframe";
  const response = isTopLevel
    ? errorResponse(HTTP_FORBIDDEN)
    : await relayRequest(deps, routes, input, url);
  response.headers.append("Content-Security-Policy", `frame-ancestors ${deps.frameAncestors}`);
  return response;
}

async function relayRequest(
  deps: ServiceWorkerDeps,
  routes: Map<string, Route>,
  { request, clientId, resultingClientId }: FetchInput,
  url: URL,
): Promise<Response> {
  const scoped = splitScopedPath(url.pathname);
  const known = routes.get(clientId) ?? (await recallRoute(deps, routes, clientId, scoped?.port));
  const source = known ?? (await sourceUrl(deps, clientId, request.referrer));
  const port = scoped?.port ?? (typeof source === "object" ? source.port : portOf(source));
  if (port === undefined) return errorResponse(HTTP_NOT_FOUND);

  const relay = await findRelay(deps, port, {
    relayClientId: known?.port === port ? known.relayClientId : undefined,
    relayId: relayIdOf(request.referrer, port),
    href: typeof source === "string" ? source : request.referrer,
  });
  if (relay === undefined) return errorResponse(HTTP_GATEWAY_TIMEOUT);
  const owners = resultingClientId === "" ? [] : [resultingClientId];
  // constraint: 所有する中継のページを全ポートに尋ねないことがあるので、URL が同じポートを持つページだけを結び付ける
  if (clientId !== "" && !routes.has(clientId) && isPagePort(source, port)) owners.push(clientId);
  remember(routes, relay, port, owners);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const message: PreviewRequest = {
    type: "preview:request",
    method: request.method,
    path: `${scoped?.path ?? url.pathname}${url.search}`,
    headers: [...request.headers],
    body: hasBody ? await request.arrayBuffer() : null,
    navigate: request.mode === "navigate",
  };
  const reply = await ask(
    relay,
    message,
    message.body === null ? [] : [message.body],
    deps.responseTimeoutMs,
  );
  if (reply === undefined) return errorResponse(HTTP_GATEWAY_TIMEOUT);
  const parsed = parseResponse(reply);
  if (parsed === undefined) return errorResponse(HTTP_BAD_GATEWAY);
  return toResponse(parsed, request.mode === "navigate");
}

/** 要求を出したページの URL が、同じポートを持つか。覚えた経路は対象にしない。 */
function isPagePort(source: string | Route, port: number): boolean {
  return typeof source === "string" && portOf(source) === port;
}

/** クライアントの中継のページを覚え、中継のページにも知らせる。 */
function remember(
  routes: Map<string, Route>,
  relay: PreviewClient,
  port: number,
  clientIds: string[],
): void {
  if (clientIds.length === 0) return;
  for (const id of clientIds) routes.set(id, { port, relayClientId: relay.id });
  const claim: RelayClaim = { type: CLAIM_MESSAGE, clientIds };
  relay.postMessage(claim, []);
}

/** Service Worker が忘れたクライアントの経路を、ID を覚えている中継のページから戻す。 */
async function recallRoute(
  deps: ServiceWorkerDeps,
  routes: Map<string, Route>,
  clientId: string,
  scopedPort: number | undefined,
): Promise<Route | undefined> {
  if (clientId === "") return undefined;
  const windows = await deps.listWindows();
  const relays = windows.filter((client) => {
    const port = relayPort(new URL(client.url).pathname);
    return port !== undefined && (scopedPort === undefined || port === scopedPort);
  });
  // constraint: 候補が 1 つ以下なら findRelay が尋ねずに選ぶので、ここで答えを待たない
  if (scopedPort !== undefined && relays.length <= 1) return undefined;
  const owner = await findByIdentity(deps, relays, ({ clientIds }) => clientIds.includes(clientId));
  const port = owner === undefined ? undefined : relayPort(new URL(owner.url).pathname);
  if (owner === undefined || port === undefined) return undefined;
  const route = { port, relayClientId: owner.id };
  routes.set(clientId, route);
  return route;
}

/** 要求を出したページの URL。クライアントが無い遷移では Referer を使う。 */
async function sourceUrl(
  deps: ServiceWorkerDeps,
  clientId: string,
  referrer: string,
): Promise<string> {
  const client = clientId === "" ? undefined : await deps.findClient(clientId);
  return client?.url ?? referrer;
}

function portOf(url: string): number | undefined {
  return URL.canParse(url) ? splitScopedPath(new URL(url).pathname)?.port : undefined;
}

function relayIdOf(referrer: string, port: number): string | undefined {
  if (!URL.canParse(referrer)) return undefined;
  const url = new URL(referrer);
  if (relayPort(url.pathname) !== port) return undefined;
  return url.searchParams.get("r") ?? undefined;
}

/** 渡す先の中継のページの手がかり。 */
type Wanted = {
  /** 前に選んだ中継のページのクライアントの ID。 */
  relayClientId: string | undefined;
  /** Referer の `?r=`。 */
  relayId: string | undefined;
  /** 要求を出したページの URL。 */
  href: string;
};

/** ポートの中継のページから、要求を出したページのものを選ぶ。 */
async function findRelay(
  deps: ServiceWorkerDeps,
  port: number,
  { relayClientId, relayId, href }: Wanted,
): Promise<PreviewClient | undefined> {
  const windows = await deps.listWindows();
  const candidates = windows.filter((client) => relayPort(new URL(client.url).pathname) === port);
  if (relayClientId !== undefined) return candidates.find((client) => client.id === relayClientId);
  // constraint: 中継のページは同じ origin の内側の iframe と主スレッドを共有し、重い処理の間は答えない(出典: https://html.spec.whatwg.org/multipage/webappapis.html#event-loops)
  if (candidates.length <= 1) return candidates[0];
  if (relayId !== undefined) {
    return findByIdentity(deps, candidates, (identity) => identity.relayId === relayId);
  }
  const answers = await Promise.all(
    candidates.map(async (client) => ({
      client,
      identity: await identify(client, deps.identifyTimeoutMs),
    })),
  );
  const relays = answers.filter(({ identity }) => identity !== undefined);
  const matched = relays
    .toReversed()
    .find(
      ({ identity }) => identity !== undefined && withoutHash(identity.href) === withoutHash(href),
    );
  return (matched ?? relays.at(-1))?.client;
}

/** 返事が条件に合う中継のページ。忙しいページの返事は、要求の応答と同じ時間まで待つ。 */
async function findByIdentity(
  deps: ServiceWorkerDeps,
  candidates: readonly PreviewClient[],
  accepts: (identity: RelayIdentity) => boolean,
): Promise<PreviewClient | undefined> {
  const matches = candidates.map(async (client) => {
    const identity = await identify(client, deps.responseTimeoutMs);
    if (identity === undefined || !accepts(identity)) throw new Error("条件に合わない");
    return client;
  });
  return Promise.any(matches).catch(() => undefined);
}

/** Referer はハッシュを持たないので、内側の iframe の URL もハッシュを除いて比べる。 */
function withoutHash(url: string): string {
  return url.split("#", 1).join("");
}

async function identify(
  client: PreviewClient,
  timeoutMs: number,
): Promise<RelayIdentity | undefined> {
  const identity = await ask(client, { type: WHO_MESSAGE }, [], timeoutMs);
  return isIdentity(identity) ? identity : undefined;
}

/** MessagePort を添えて送り、最初の返事を待つ。時間内に返事が無いときは undefined にする。 */
function ask(
  client: PreviewClient,
  message: object,
  transfer: Transferable[],
  timeoutMs: number,
): Promise<unknown> {
  const { port1, port2 } = new MessageChannel();
  return new Promise((resolve) => {
    const finish = (value: unknown) => {
      clearTimeout(timer);
      port1.close();
      resolve(value);
    };
    const timer = setTimeout(() => finish(undefined), timeoutMs);
    port1.addEventListener("message", ({ data }: MessageEvent<unknown>) => finish(data));
    port1.start();
    client.postMessage(message, [port2, ...transfer]);
  });
}

function isIdentity(value: unknown): value is RelayIdentity {
  if (typeof value !== "object" || value === null) return false;
  if (!("relayId" in value) || !("href" in value) || !("clientIds" in value)) return false;
  if (typeof value.relayId !== "string" || typeof value.href !== "string") return false;
  const { clientIds } = value;
  return Array.isArray(clientIds) && clientIds.every((id: unknown) => typeof id === "string");
}

function isHeaderList(value: unknown): value is HeaderList {
  return (
    Array.isArray(value) &&
    value.every(
      (entry: unknown) =>
        Array.isArray(entry) &&
        entry.length === HEADER_ENTRY_LENGTH &&
        entry.every((part: unknown) => typeof part === "string"),
    )
  );
}

const MIN_STATUS = 200;
const MAX_STATUS = 599;

/** ツールのページの返事を読む。`{ error }` と、形の違う返事は undefined にする。 */
function parseResponse(value: unknown): PreviewResponse | undefined {
  if (typeof value !== "object" || value === null || messageType(value) !== undefined) {
    return undefined;
  }
  if (!("status" in value) || !("statusText" in value)) return undefined;
  if (!("headers" in value) || !("body" in value)) return undefined;
  const { status, statusText, headers, body } = value;
  if (typeof status !== "number" || !Number.isInteger(status)) return undefined;
  if (status < MIN_STATUS || status > MAX_STATUS) return undefined;
  if (typeof statusText !== "string" || !isHeaderList(headers)) return undefined;
  if (body !== null && !(body instanceof ArrayBuffer)) return undefined;
  return { status, statusText, headers, body };
}

function isolate(headers: Headers): Headers {
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  return headers;
}

function errorResponse(status: number): Response {
  return new Response(null, { status, headers: isolate(new Headers()) });
}

function toResponse(
  { status, statusText, headers, body }: PreviewResponse,
  isDocument: boolean,
): Response {
  const merged = isolate(new Headers(headers));
  const content = NULL_BODY_STATUSES.has(status) ? null : body;
  if (content === null || !isDocument || !isUtf8Html(merged.get("Content-Type"))) {
    return new Response(content, { status, statusText, headers: merged });
  }
  merged.delete("Content-Length");
  merged.delete("Content-Encoding");
  merged.delete("ETag");
  return new Response(injectShim(new TextDecoder().decode(content)), {
    status,
    statusText,
    headers: merged,
  });
}

/** UTF-8 で読み直しても文字が変わらない HTML か。charset が無いものも含める。 */
function isUtf8Html(contentType: string | null): boolean {
  const type = contentType?.toLowerCase() ?? "";
  const charset = /;\s*charset\s*=\s*"?([^";\s]*)/.exec(type)?.[1];
  return type.startsWith("text/html") && (charset === undefined || /^utf-?8$/.test(charset));
}

/**
 * HTML の先頭に、WebSocket を差し替えるスクリプトを足す。ページのどのスクリプトよりも先に実行するためである。
 *
 * @param html 応答の本文
 * @returns `<head>` の直後、無ければ doctype の直後、どちらも無ければ先頭にスクリプトを足した HTML。
 *   コメントの中の `<head>` と doctype は数えない
 * @example
 * injectShim("<head></head>");
 */
export function injectShim(html: string): string {
  const tag = `<script src="${WS_SHIM_PATH}"></script>`;
  const visible = html.replaceAll(/<!--[\s\S]*?(?:-->|$)/g, (comment) =>
    " ".repeat(comment.length),
  );
  const head = /<head(\s[^>]*)?>/i.exec(visible) ?? /^\s*<!doctype[^>]*>/i.exec(visible);
  if (head === null) return `${tag}${html}`;
  const end = head.index + head[0].length;
  return `${html.slice(0, end)}${tag}${html.slice(end)}`;
}
