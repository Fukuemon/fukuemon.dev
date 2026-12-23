import {
  RELAY_SCRIPT_PATH,
  relayPort,
  SCOPE_PATH,
  SERVICE_WORKER_PATH,
  splitScopedPath,
  WS_SHIM_PATH,
} from "../protocol";
import { relayPage } from "./relay-page";
import { returnPage } from "./return-page";

const HTTP_OK = 200;
const HTTP_TEMPORARY_REDIRECT = 307;
const HTTP_NOT_FOUND = 404;

/** Worker の環境。値は wrangler.jsonc にある。 */
export type Env = {
  /** dist/ の静的アセット。 */
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  /** ツールのページの origin。 */
  TOOL_ORIGIN: string;
  /** ツールのページを埋め込む記事の origin。 */
  SITE_ORIGIN: string;
};

/** 公開する URL と、dist/ のファイル名の対応。 */
const SCRIPTS: ReadonlyMap<string, string> = new Map([
  [RELAY_SCRIPT_PATH, "/relay.js"],
  [SERVICE_WORKER_PATH, "/sw.js"],
  [WS_SHIM_PATH, "/ws-shim.js"],
]);

/**
 * プレビューの origin の要求に答える。配るのは、中継のページと 3 つのスクリプトだけである。
 * Service Worker のスコープの外へ出たプレビューの要求は、Referer のポートの下へ 307 で戻す。
 * Referer でポートが決まらない iframe の遷移には、中継のページからポートを読んで戻る HTML を返す。
 *
 * @param request 受けた要求
 * @param env wrangler.jsonc の binding と vars
 * @returns どの応答にも COEP と CORP を付けた応答。当てはまる経路が無いときと、戻る HTML は 404
 */
export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const script = SCRIPTS.get(url.pathname);
  if (script !== undefined) return serveScript(env, url, script);
  if (relayPort(url.pathname) !== undefined) {
    return respond(relayPage(env.TOOL_ORIGIN), HTTP_OK, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `frame-ancestors ${env.TOOL_ORIGIN} ${env.SITE_ORIGIN}`,
      // constraint: 内側の iframe の最初の遷移の Referer に ?r= が要るので、同じ origin にはクエリも送る(出典: https://www.w3.org/TR/referrer-policy/)
      "Referrer-Policy": "same-origin",
      "Cache-Control": "no-cache",
    });
  }
  const location = backToScope(request, url);
  if (location !== undefined) return respond(null, HTTP_TEMPORARY_REDIRECT, { Location: location });
  if (isLostFrame(request, url)) {
    return respond(returnPage(), HTTP_NOT_FOUND, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `frame-ancestors ${frameAncestors(env)}`,
      "Cache-Control": "no-store",
    });
  }
  return respond(null, HTTP_NOT_FOUND, {});
}

/** プレビューの応答を埋め込める祖先。内側の iframe の親は、同じ origin の中継のページである。 */
function frameAncestors(env: Env): string {
  return `'self' ${env.TOOL_ORIGIN} ${env.SITE_ORIGIN}`;
}

async function serveScript(env: Env, url: URL, file: string): Promise<Response> {
  const asset = await env.ASSETS.fetch(new Request(new URL(file, url)));
  if (!asset.ok) return respond(null, HTTP_NOT_FOUND, {});
  const body =
    url.pathname === SERVICE_WORKER_PATH
      ? `self.PREVIEW_FRAME_ANCESTORS=${JSON.stringify(frameAncestors(env))};\n${await asset.text()}`
      : asset.body;
  return respond(body, HTTP_OK, {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "no-cache",
  });
}

/** この Worker と Service Worker が使うパス。戻す対象にすると循環する。 */
function isOwnPath(pathname: string): boolean {
  return pathname.startsWith(SCOPE_PATH) || pathname.startsWith("/__relay");
}

function isLostFrame(request: Request, url: URL): boolean {
  return (
    !isOwnPath(url.pathname) &&
    request.method === "GET" &&
    request.headers.get("Sec-Fetch-Mode") === "navigate" &&
    request.headers.get("Sec-Fetch-Dest") === "iframe"
  );
}

/** 絶対パスのリンク、リダイレクト、history.pushState はスコープの外の URL になるので、戻し先を Referer のポートから作る。 */
function backToScope(request: Request, url: URL): string | undefined {
  if (isOwnPath(url.pathname)) return undefined;
  const referer = request.headers.get("Referer");
  if (referer === null || !URL.canParse(referer)) return undefined;
  const from = new URL(referer);
  if (from.origin !== url.origin) return undefined;
  const port = splitScopedPath(from.pathname)?.port ?? relayPort(from.pathname);
  return port === undefined ? undefined : `${SCOPE_PATH}${port}${url.pathname}${url.search}`;
}

function respond(body: BodyInit | null, status: number, headers: Record<string, string>): Response {
  return new Response(body, {
    status,
    headers: {
      ...headers,
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
