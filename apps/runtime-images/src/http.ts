const WEAK_ETAG_PREFIX = "W/";
const MS_PER_SECOND = 1000;

/** 解決した Range の結果。`ignore` は Range を無視して全体を返し、`unsatisfiable` は 416 にする。 */
export type RangeResult =
  | { readonly kind: "ignore" }
  | { readonly kind: "unsatisfiable" }
  | { readonly kind: "partial"; readonly start: number; readonly end: number };

/** 事前 `head` なしで R2 `get` へ渡せる単純なバイト範囲（`bytes=start-end` または `bytes=start-`）。 */
export type SimpleRange =
  | { readonly kind: "bounded"; readonly start: number; readonly end: number }
  | { readonly kind: "open"; readonly start: number };

/**
 * 単純な単一 Range（`bytes=start-end` で `end >= start`、または `bytes=start-`）だけを解析する。
 *
 * suffix Range、複数範囲、不正文法、逆転範囲、安全整数を超える値は `undefined` を返す。
 */
export function parseSimpleRange(header: string): SimpleRange | undefined {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header.trim());
  if (!match) return undefined;
  const first = match[1] ?? "";
  const last = match[2] ?? "";
  const start = Number(first);
  if (!Number.isSafeInteger(start) || start < 0) return undefined;
  if (last === "") return { kind: "open", start };
  const end = Number(last);
  if (!Number.isSafeInteger(end) || end < start) return undefined;
  return { kind: "bounded", start, end };
}

/**
 * `Range` ヘッダを、オブジェクトの大きさに対するバイトの範囲にする。
 *
 * `bytes` の単位で 1 つの範囲だけを扱う。
 * 複数の範囲、単位の違い、文法の誤り、終わりが始まりより小さい範囲は、無視して全体を返す。
 * 始まりが大きさ以上の範囲と、長さ 0 の末尾の範囲は、満たせない範囲にする。
 */
export function resolveRange(header: string, size: number): RangeResult {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return { kind: "ignore" };
  const first = match[1] ?? "";
  const last = match[2] ?? "";
  if (first === "" && last === "") return { kind: "ignore" };
  if (first === "") {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return { kind: "unsatisfiable" };
    return { kind: "partial", start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  if (last !== "" && Number(last) < start) return { kind: "ignore" };
  if (!Number.isSafeInteger(start) || start >= size) return { kind: "unsatisfiable" };
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
  return { kind: "partial", start, end };
}

/**
 * `If-None-Match` が ETag に一致するかを、弱い比較で判定する。
 *
 * `*` はオブジェクトがあれば一致する。値はコンマで区切った ETag の並びとして読む。
 */
export function matchesIfNoneMatch(header: string, etag: string): boolean {
  const target = stripWeak(etag);
  return header.split(",").some((token) => {
    const value = token.trim();
    return value === "*" || stripWeak(value) === target;
  });
}

/**
 * `If-Range` が、現在のオブジェクトに一致するかを判定する。
 *
 * 一致するのは、強い ETag が完全に等しいときと、`Last-Modified` と同じ時刻の HTTP 日付のときだけである。
 * 弱い ETag と、どちらでもない値は一致しない。
 */
export function matchesIfRange(header: string, etag: string, uploaded: Date): boolean {
  const value = header.trim();
  if (value.startsWith("W/")) return false;
  if (value.startsWith('"')) return value === etag;
  const time = Date.parse(value);
  return !Number.isNaN(time) && time === lastModifiedTime(uploaded);
}

/** `Last-Modified` に返す HTTP 日付。秒より細かい時刻は切り捨てる。 */
export function formatLastModified(uploaded: Date): string {
  return new Date(lastModifiedTime(uploaded)).toUTCString();
}

/**
 * R2 の `httpEtag` を、`ETag` に返す強い形にする。
 *
 * R2 は強い ETag を返すので、通常は何も変えない。
 * `W/` が付いていたときは外す。弱い ETag だと、unkernel が `If-Range` を付けた再訪の要求で失敗するため。
 */
export function toStrongEtag(httpEtag: string): string {
  return stripWeak(httpEtag);
}

function stripWeak(etag: string): string {
  return etag.startsWith(WEAK_ETAG_PREFIX) ? etag.slice(WEAK_ETAG_PREFIX.length) : etag;
}

function lastModifiedTime(uploaded: Date): number {
  return Math.floor(uploaded.getTime() / MS_PER_SECOND) * MS_PER_SECOND;
}
