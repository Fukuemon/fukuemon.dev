const EXPOSED_HEADERS = "ETag, Last-Modified, Content-Range, Content-Length, Accept-Ranges";
const ALLOWED_METHODS = "GET, HEAD, OPTIONS";
const ALLOWED_HEADERS = "Range, If-Range, If-None-Match";
const PREFLIGHT_MAX_AGE_SECONDS = "86400";

/**
 * 実応答に付ける CORS のヘッダを作る。
 *
 * `Vary: Origin` は常に付ける。`Origin` が許可する origin と完全に一致したときだけ、
 * `Access-Control-Allow-Origin` と `Access-Control-Expose-Headers` を付ける。
 */
export function corsHeaders(origin: string | null, allowedOrigin: string): Headers {
  const headers = new Headers({ Vary: "Origin" });
  if (isAllowedOrigin(origin, allowedOrigin)) {
    headers.set("Access-Control-Allow-Origin", allowedOrigin);
    headers.set("Access-Control-Expose-Headers", EXPOSED_HEADERS);
  }
  return headers;
}

/**
 * preflight（`OPTIONS`）に付ける CORS のヘッダを足す。
 *
 * 許可する origin のときだけ、許可するメソッドとヘッダと保持の秒数を足す。
 */
export function addPreflightHeaders(
  headers: Headers,
  origin: string | null,
  allowedOrigin: string,
): void {
  if (!isAllowedOrigin(origin, allowedOrigin)) return;
  headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
  headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  headers.set("Access-Control-Max-Age", PREFLIGHT_MAX_AGE_SECONDS);
}

function isAllowedOrigin(origin: string | null, allowedOrigin: string): boolean {
  return allowedOrigin !== "" && origin === allowedOrigin;
}
