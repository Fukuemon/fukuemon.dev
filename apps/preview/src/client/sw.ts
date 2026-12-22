import {
  messageType,
  relayPort,
  SERVICE_WORKER_PATH,
  splitScopedPath,
  WHO_MESSAGE,
  WS_SHIM_PATH,
  type HeaderList,
  type PreviewRequest,
  type PreviewResponse,
  type RelayIdentity,
} from "../protocol";

/** Service Worker のクライアントのうち、使う部分。 */
export type PreviewClient = {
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
  /** 中継のページの返事を待つ時間。 */
  identifyTimeoutMs: number;
  /** ツールのページの返事を待つ時間。 */
  responseTimeoutMs: number;
};

/** fetch のイベントから読む値。 */
export type FetchInput = {
  request: Pick<Request, "url" | "method" | "mode" | "referrer" | "headers" | "arrayBuffer">;
  clientId: string;
  resultingClientId: string;
};

/** クライアントがどのポートの、どの中継のページのものか。 */
type Route = { port: number; relayId: string | undefined };

type Relay = PreviewClient & Partial<RelayIdentity>;

/** 中継せずにネットワークから読むパス。Worker が配るスクリプトである。 */
const NETWORK_PATHS: ReadonlySet<string> = new Set([SERVICE_WORKER_PATH, WS_SHIM_PATH]);

/** 本文を持てない状態コード。 */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([101, 103, 204, 205, 304]);

/**
 * プレビューの要求を、中継のページを通してツールのページに渡す処理を作る。
 *
 * ポートは、URL の `/__uk/<port>/`、要求したクライアント、Referer の順に決める。
 * 同じポートの中継のページが複数あるときは、Referer の `?r=`、内側の iframe の URL の順に見分け、
 * どちらでも決まらないときは最後のものにする。中継のページが 1 つのときは、尋ねずにそれに渡す。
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
  { request, clientId, resultingClientId }: FetchInput,
  url: URL,
): Promise<Response> {
  const scoped = splitScopedPath(url.pathname);
  const known = routes.get(clientId);
  const source = known ?? (await sourceUrl(deps, clientId, request.referrer));
  const port = scoped?.port ?? (typeof source === "object" ? source.port : portOf(source));
  if (port === undefined) return errorResponse(404);

  const relay = await findRelay(deps, port, {
    relayId: known?.relayId ?? relayIdOf(request.referrer),
    href: typeof source === "string" ? source : request.referrer,
  });
  if (relay === undefined) return errorResponse(504);
  const owner = resultingClientId === "" ? clientId : resultingClientId;
  const isNewRoute = resultingClientId !== "" || !routes.has(owner);
  if (owner !== "" && isNewRoute) routes.set(owner, { port, relayId: relay.relayId });

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const message: PreviewRequest = {
    type: "preview:request",
    method: request.method,
    path: `${scoped?.path ?? url.pathname}${url.search}`,
    headers: [...request.headers],
    body: hasBody ? await request.arrayBuffer() : null,
  };
  const reply = await ask(
    relay,
    message,
    message.body === null ? [] : [message.body],
    deps.responseTimeoutMs,
  );
  if (reply === undefined) return errorResponse(504);
  const response = parseResponse(reply);
  return response === undefined ? errorResponse(502) : toResponse(response);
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

function relayIdOf(referrer: string): string | undefined {
  if (!URL.canParse(referrer)) return undefined;
  const url = new URL(referrer);
  if (relayPort(url.pathname) === undefined) return undefined;
  return url.searchParams.get("r") ?? undefined;
}

/** ポートの中継のページに識別子と内側の URL を尋ね、要求を出したページのものを選ぶ。 */
async function findRelay(
  deps: ServiceWorkerDeps,
  port: number,
  wanted: { relayId: string | undefined; href: string },
): Promise<Relay | undefined> {
  const windows = await deps.listWindows();
  const candidates = windows.filter((client) => relayPort(new URL(client.url).pathname) === port);
  // constraint: 中継のページは同じ origin の内側の iframe と主スレッドを共有し、重い処理の間は答えない(出典: https://html.spec.whatwg.org/multipage/webappapis.html#event-loops)
  if (candidates.length <= 1) return candidates[0];
  const answers = await Promise.all(
    candidates.map(async (client): Promise<Relay | undefined> => {
      const identity = await ask(client, { type: WHO_MESSAGE }, [], deps.identifyTimeoutMs);
      if (!isIdentity(identity)) return undefined;
      return {
        url: client.url,
        postMessage: (message, transfer) => client.postMessage(message, transfer),
        relayId: identity.relayId,
        href: identity.href,
      };
    }),
  );
  const relays = answers.filter((relay) => relay !== undefined);
  return (
    relays.find((relay) => relay.relayId === wanted.relayId) ??
    relays.toReversed().find((relay) => relay.href === wanted.href) ??
    relays.at(-1)
  );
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
  if (!("relayId" in value) || !("href" in value)) return false;
  return typeof value.relayId === "string" && typeof value.href === "string";
}

function isHeaderList(value: unknown): value is HeaderList {
  return (
    Array.isArray(value) &&
    value.every(
      (entry: unknown) =>
        Array.isArray(entry) &&
        entry.length === 2 &&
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

function toResponse({ status, statusText, headers, body }: PreviewResponse): Response {
  const merged = isolate(new Headers(headers));
  const isHtml = merged.get("Content-Type")?.toLowerCase().startsWith("text/html") === true;
  const content = NULL_BODY_STATUSES.has(status) ? null : body;
  if (content === null || !isHtml) {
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

/**
 * HTML の先頭に、WebSocket を差し替えるスクリプトを足す。ページのどのスクリプトよりも先に実行するためである。
 *
 * @param html 応答の本文
 * @returns `<head>` の直後、無ければ doctype の直後にスクリプトを足した HTML
 * @example
 * injectShim("<head></head>");
 */
export function injectShim(html: string): string {
  const tag = `<script src="${WS_SHIM_PATH}"></script>`;
  const head = /<head(\s[^>]*)?>/i.exec(html) ?? /^\s*<!doctype[^>]*>/i.exec(html);
  if (head === null) return `${tag}${html}`;
  const end = head.index + head[0].length;
  return `${html.slice(0, end)}${tag}${html.slice(end)}`;
}
