/**
 * Yaegi で動かすコードの net/http が使う fetch を、Web Worker と同じ origin へのリクエストだけを通すものにする (docs/adr/go-sandbox-origin.md)。
 * ほかの origin へのリクエストは、送らずに失敗させる。redirect を error にして、同じ origin からのリダイレクトでほかの origin に届かないようにする。
 * Go のコードは、ヘッダの js.fetch:redirect で redirect を指定できるので、渡された値を上書きする。
 *
 * @param realFetch - 委譲先の元の `fetch` 関数
 * @param origin - 許可する基準の origin
 * @returns 同じ origin へのリクエストだけを通す `fetch` 関数
 */
export function sameOriginFetch(realFetch: typeof fetch, origin: string): typeof fetch {
  return (input, init) => {
    let url: URL;
    try {
      url = new URL(input instanceof Request ? input.url : String(input), origin);
    } catch (error) {
      return Promise.reject(error);
    }
    if (url.origin !== origin) {
      return Promise.reject(new TypeError(`ほかの origin へは送れません: ${url.origin}`));
    }
    return realFetch(input, { ...init, redirect: "error" });
  };
}
