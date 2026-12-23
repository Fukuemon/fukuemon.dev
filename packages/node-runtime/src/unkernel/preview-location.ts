/** ゲストの応答の `Location` を、プレビューのポートのパスの下に書き換える。 */

const SCOPED = /^\/__uk\/(\d{1,5})\//;
const MAX_PORT = 65_535;

const isScoped = (pathname: string) => {
  const port = Number(SCOPED.exec(pathname)?.[1]);
  return port >= 1 && port <= MAX_PORT;
};

/**
 * `/` で始まり `//` で始まらない `Location` を、`/__uk/<port>` の下のパスにする。ほかの値は変えない。
 * `..` を解決してから接頭辞を足すので、別のポートやスコープの外へは出ない。
 *
 * @param location 応答の `Location` の値。1 文字を 1 バイトで表した文字列
 * @param port 要求を受けたゲストのポート。1 から 65535
 * @returns 書き換えた値。`/__uk/<port>/` の形で始まる値には、接頭辞を足さない
 * @example
 * scopeLocation("/callback", 3000); // "/__uk/3000/callback"
 */
export function scopeLocation(location: string, port: number): string {
  if (!location.startsWith("/") || location.startsWith("//")) return location;
  const bytes = Uint8Array.from(location, (character) => character.charCodeAt(0));
  // constraint: 基準の URL を第 2 引数に渡すと /\host が別のホストになるので、前につなぐ(出典: https://url.spec.whatwg.org/#relative-slash-state)
  const url = new URL(`http://localhost${new TextDecoder().decode(bytes)}`);
  const path = `${url.pathname}${url.search}${url.hash}`;
  return isScoped(url.pathname) ? path : `/__uk/${port}${path}`;
}
