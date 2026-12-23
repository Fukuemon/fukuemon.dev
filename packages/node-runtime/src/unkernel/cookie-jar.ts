/**
 * ゲストのサーバーの Cookie を、メモリだけに保管する。読み方は RFC 6265 の 5 節に従う。
 * `__Host-` と `__Secure-` の接頭辞の条件、`Partitioned`、期限の上限は確認しない。
 * `Secure` の Cookie も送る。通信と `document.cookie` は扱わない。
 */

const MAX_PAIR_LENGTH = 4096;
const MAX_COOKIES = 50;
const MS_PER_SECOND = 1000;

type Cookie = {
  name: string;
  value: string;
  path: string;
  /** ミリ秒。無いものはセッションの Cookie で、Infinity にする。 */
  expiresAt: number;
  /** 作った順の連番。 */
  order: number;
};

const SPACE = 0x20;
const DELETE = 0x7f;
const TAB = 0x09;

// constraint: タブを除く制御文字を含む Set-Cookie は、全体を捨てる(出典: https://www.rfc-editor.org/rfc/rfc6265#section-5.2)
const hasControlCharacter = (text: string) =>
  Array.from(text, (character) => character.charCodeAt(0)).some(
    (code) => (code < SPACE && code !== TAB) || code === DELETE,
  );

const trim = (text: string) => text.replaceAll(/^[\t ]+|[\t ]+$/g, "");

function splitPair(text: string): [string, string] | undefined {
  const at = text.indexOf("=");
  return at < 0 ? undefined : [trim(text.slice(0, at)), trim(text.slice(at + 1))];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// constraint: cookie-date の区切りの文字である(出典: https://www.rfc-editor.org/rfc/rfc6265#section-5.1.1)
const DATE_DELIMITER = /[\t\x20-\x2f\x3b-\x40\x5b-\x60\x7b-\x7e]+/;
const TIME = /^(\d{1,2}):(\d{1,2}):(\d{1,2})(?:\D.*)?$/;
const DAY = /^(\d{1,2})(?:\D.*)?$/;
const YEAR = /^(\d{2,4})(?:\D.*)?$/;
const MONTH_LENGTH = 3;
const EARLIEST_YEAR = 1601;
const CENTURY = 100;
const SHORT_YEAR_PIVOT = 70;
const YEAR_1900 = 1900;
const YEAR_2000 = 2000;
const MAX_HOUR = 23;
const MAX_MINUTE = 59;

type DateParts = { time?: number[]; day?: number; month?: number; year?: number };

function readDateToken(parts: DateParts, token: string): void {
  const time = TIME.exec(token);
  if (parts.time === undefined && time) {
    parts.time = time.slice(1).map(Number);
    return;
  }
  const day = DAY.exec(token);
  if (parts.day === undefined && day) {
    parts.day = Number(day[1]);
    return;
  }
  const month = MONTHS.indexOf(token.slice(0, MONTH_LENGTH).toLowerCase());
  if (parts.month === undefined && month >= 0) {
    parts.month = month;
    return;
  }
  const year = YEAR.exec(token);
  if (parts.year === undefined && year) parts.year = Number(year[1]);
}

const fullYear = (year: number) => {
  if (year >= CENTURY) return year;
  return year + (year >= SHORT_YEAR_PIVOT ? YEAR_1900 : YEAR_2000);
};

/** `Expires` の値を UTC のミリ秒にする。読めないときは undefined である。 */
function parseCookieDate(value: string): number | undefined {
  const parts: DateParts = {};
  for (const token of value.split(DATE_DELIMITER)) {
    if (token !== "") readDateToken(parts, token);
  }
  const { time, day, month, year } = parts;
  if (time === undefined || day === undefined || month === undefined || year === undefined) {
    return undefined;
  }
  const [hour = 0, minute = 0, second = 0] = time;
  const full = fullYear(year);
  if (full < EARLIEST_YEAR || hour > MAX_HOUR) return undefined;
  if (minute > MAX_MINUTE || second > MAX_MINUTE) return undefined;
  const at = Date.UTC(full, month, day, hour, minute, second);
  return new Date(at).getUTCDate() === day ? at : undefined;
}

type Attributes = { maxAge?: number; expires?: number; path?: string; domain?: string };

const MAX_AGE = /^[-\d]\d*$/;

function readAttribute(attributes: Attributes, text: string): void {
  const [name, value] = splitPair(text) ?? [trim(text), ""];
  switch (name.toLowerCase()) {
    case "max-age": {
      if (MAX_AGE.test(value) && value !== "-") attributes.maxAge = Number(value);
      return;
    }
    case "expires": {
      const at = parseCookieDate(value);
      if (at !== undefined) attributes.expires = at;
      return;
    }
    case "path": {
      attributes.path = value;
      return;
    }
    case "domain": {
      if (value !== "") attributes.domain = value.replace(/^\./, "").toLowerCase();
      return;
    }
    default:
  }
}

function defaultPath(requestPath: string): string {
  const slash = requestPath.lastIndexOf("/");
  return requestPath.startsWith("/") && slash > 0 ? requestPath.slice(0, slash) : "/";
}

function expiryOf({ maxAge, expires }: Attributes, now: number): number {
  if (maxAge === undefined) return expires ?? Number.POSITIVE_INFINITY;
  return maxAge <= 0 ? 0 : now + maxAge * MS_PER_SECOND;
}

function parseSetCookie(
  header: string,
  requestPath: string,
  hosts: readonly string[],
  now: number,
): Omit<Cookie, "order"> | undefined {
  if (hasControlCharacter(header)) return undefined;
  const [first = "", ...rest] = header.split(";");
  const pair = splitPair(first);
  if (pair === undefined) return undefined;
  const [name, value] = pair;
  if (name === "" || name.length + value.length > MAX_PAIR_LENGTH) return undefined;
  const attributes: Attributes = {};
  for (const text of rest) readAttribute(attributes, text);
  const { domain, path } = attributes;
  if (domain !== undefined && !hosts.includes(domain)) return undefined;
  return {
    name,
    value,
    path: path?.startsWith("/") ? path : defaultPath(requestPath),
    expiresAt: expiryOf(attributes, now),
  };
}

function matchesPath(requestPath: string, cookiePath: string): boolean {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith("/") || requestPath[cookiePath.length] === "/";
}

/**
 * 実行環境 1 つ分の Cookie の保管を作る。ポートの間で共有する。
 *
 * @param options.hosts `Domain` の属性で受けるホスト名。小文字で書く
 * @param options.now 現在の時刻をミリ秒で返す関数
 * @returns `store` は応答の `Set-Cookie` を保管し、`headerFor` は要求の `Cookie` の値を返す。`clear` は全て消す
 * @example
 * const jar = createCookieJar({ hosts: ["localhost"] });
 * jar.store("/login", ["state=abc; Path=/"]);
 * jar.headerFor("/callback"); // "state=abc"
 */
export function createCookieJar(options: { hosts: readonly string[]; now?: () => number }) {
  const { hosts, now = Date.now } = options;
  const cookies = new Map<string, Cookie>();
  let created = 0;

  const removeExpired = () => {
    const at = now();
    for (const [key, { expiresAt }] of cookies) if (expiresAt <= at) cookies.delete(key);
  };

  const evict = () => {
    const oldest = [...cookies].sort(([, a], [, b]) => a.order - b.order);
    for (const [key] of oldest.slice(0, Math.max(0, oldest.length - MAX_COOKIES))) {
      cookies.delete(key);
    }
  };

  const put = (cookie: Omit<Cookie, "order">) => {
    // constraint: 名前は ; を含まないので、名前とパスの組を 1 つの文字列にできる(出典: https://www.rfc-editor.org/rfc/rfc6265#section-5.2)
    const key = `${cookie.name};${cookie.path}`;
    const order = cookies.get(key)?.order ?? created++;
    cookies.set(key, { ...cookie, order });
  };

  return {
    store: (requestPath: string, setCookies: readonly string[]) => {
      for (const header of setCookies) {
        const cookie = parseSetCookie(header, requestPath, hosts, now());
        if (cookie) put(cookie);
        removeExpired();
        evict();
      }
    },
    headerFor: (requestPath: string): string | undefined => {
      removeExpired();
      const matched = [...cookies.values()]
        .filter(({ path }) => matchesPath(requestPath, path))
        .sort((a, b) => b.path.length - a.path.length || a.order - b.order);
      if (matched.length === 0) return undefined;
      return matched.map(({ name, value }) => `${name}=${value}`).join("; ");
    },
    clear: () => cookies.clear(),
  };
}
