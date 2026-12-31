/** 配信するオブジェクトの種類ごとの応答の既定値。 */
export type Route = {
  readonly key: string;
  readonly contentType: string;
  readonly contentEncoding?: "br";
  readonly cacheControl: string;
  readonly immutable: boolean;
};

/** 配信するパスの検査の結果。`bad` は 400、`none` は 404 になる。 */
export type RouteResult =
  | { readonly kind: "route"; readonly route: Route }
  | { readonly kind: "bad" }
  | { readonly kind: "none" };

const IMMUTABLE = "public, max-age=31536000, immutable";
const ID = "[A-Za-z0-9][A-Za-z0-9._-]*";
/** ソースの控えの組。scripts/unkernel-sources.json の組と同じ名前にする。 */
const SOURCE_GROUPS = [
  "alpine-baselayout",
  "apk-tools",
  "busybox-r31",
  "busybox-r32",
  "gcc",
  "linux",
  "musl",
  "pax-utils",
  "unkernel",
  "zstd",
].join("|");

type Pattern = {
  readonly regexp: RegExp;
  readonly contentType: string;
  readonly contentEncoding?: "br";
  readonly cacheControl: string;
};

const PATTERNS: readonly Pattern[] = [
  {
    regexp: new RegExp(`^/images/os/node/${ID}/pruned\\.erofs$`),
    contentType: "application/octet-stream",
    cacheControl: IMMUTABLE,
  },
  {
    regexp: new RegExp(`^/images/nm/${ID}/${ID}/nm-pb\\.erofs$`),
    contentType: "application/octet-stream",
    cacheControl: IMMUTABLE,
  },
  {
    regexp: new RegExp(`^/images/kernel/${ID}/unkernel-smp\\.wasm$`),
    contentType: "application/wasm",
    contentEncoding: "br",
    cacheControl: IMMUTABLE,
  },
  {
    regexp: new RegExp(`^/images/(?:os/node/${ID}|nm/${ID}/${ID}|kernel/${ID})/NOTICE\\.md$`),
    contentType: "text/markdown; charset=utf-8",
    cacheControl: "no-cache",
  },
  {
    regexp: new RegExp(`^/images/(?:os/node/${ID}|nm/${ID}/${ID}|kernel/${ID})/sbom\\.json$`),
    contentType: "application/json; charset=utf-8",
    cacheControl: "no-cache",
  },
  {
    regexp: new RegExp(`^/images/sources/(?:${SOURCE_GROUPS})/${ID}\\.tar$`),
    contentType: "application/x-tar",
    cacheControl: IMMUTABLE,
  },
  {
    regexp: new RegExp(`^/images/node/${ID}\\.json$`),
    contentType: "application/json; charset=utf-8",
    cacheControl: "no-cache",
  },
];

/**
 * 要求の URL から、配信するオブジェクトの種類と R2 のキーを決める。
 *
 * パスは許可するパターンだけに一致させる。
 * `%` と `\` を含む、`..` や空のセグメントを含む URL は、別のキーを指しうるので 400 にする。
 * パターンに一致しない URL は 404 にする。
 * `Request` は `%2e%2e` と `\` を解析のときに正規化することがあり、その URL は許可するパターンに一致したときだけ、その正規化後のキーを返す。
 */
export function resolveRoute(url: string): RouteResult {
  // constraint: URL の解析は %2e%2e と \ を正規化して消す。受け取った文字列で先に確認し、正規化済みの URL は許可するパターンだけで絞る
  const pathname = rawPathname(url);
  if (pathname === "/") return { kind: "none" };
  if (pathname.includes("%") || pathname.includes("\\")) return { kind: "bad" };
  const segments = pathname.split("/").slice(1);
  if (segments.some((segment) => segment === "" || segment === "." || segment.includes(".."))) {
    return { kind: "bad" };
  }
  for (const pattern of PATTERNS) {
    if (pattern.regexp.test(pathname)) {
      return {
        kind: "route",
        route: {
          key: pathname.slice(1),
          contentType: pattern.contentType,
          cacheControl: pattern.cacheControl,
          immutable: pattern.cacheControl === IMMUTABLE,
          ...(pattern.contentEncoding ? { contentEncoding: pattern.contentEncoding } : {}),
        },
      };
    }
  }
  return { kind: "none" };
}

function rawPathname(url: string): string {
  const afterScheme = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "");
  const end = afterScheme.search(/[?#]/);
  const path = end === -1 ? afterScheme : afterScheme.slice(0, end);
  return path === "" ? "/" : path;
}
