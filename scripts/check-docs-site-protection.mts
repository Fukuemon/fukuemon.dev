#!/usr/bin/env node
/**
 * 公開した文書のサイトの 1 つの URL が保護されていることを、認証のない要求で確認する。
 *
 * リダイレクトを 1 つずつたどり、着いた先が指定した認証の画面のホストかそのサブドメインであり、途中と最後の応答に保護した中身の文字列がなければ保護されている。
 * サブパスに置いたカタログや図は、URL と文字列を替えて 1 つずつ確認する。
 *
 * 使い方: node scripts/check-docs-site-protection.mts <サイトの URL> <保護した中身にだけある文字列> <認証の画面のホスト>
 *
 * 終了コード: 0 は保護されている、1 は保護されていない、2 は引数の誤りか要求の失敗
 */

const USAGE = "使い方: node scripts/check-docs-site-protection.mts <サイトの URL> <保護した中身にだけある文字列> <認証の画面のホスト>";
const ARGV_START = 2;
const MAX_REDIRECTS = 10;
const HTTP_REDIRECT_MIN = 300;
const HTTP_REDIRECT_END = 400;
const EXIT_UNPROTECTED = 1;
const EXIT_USAGE = 2;

/** 保護を確かめた結果の終了コードと文。code が 0 の文は標準出力へ、ほかは標準エラーへ出す。 */
type Outcome = Readonly<{ code: 0 | typeof EXIT_UNPROTECTED | typeof EXIT_USAGE; message: string }>;

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * CLI の起点。引数を確かめ、サイトの URL からリダイレクトをたどって、保護されているかを出す。
 *
 * @returns 終了コード
 */
async function main(): Promise<number> {
  const outcome = await check(process.argv.slice(ARGV_START));
  if (outcome.code === 0) console.log(outcome.message);
  else console.error(outcome.message);
  return outcome.code;
}

/** 引数を確かめ、リダイレクトをたどって、保護されているかを判定する。 */
async function check(args: readonly string[]): Promise<Outcome> {
  const [url, marker, authArg] = args;
  if (!url || !marker || !authArg) return { code: EXIT_USAGE, message: USAGE };
  let site: URL;
  try {
    site = new URL(url);
  } catch {
    return { code: EXIT_USAGE, message: `URL ではない: ${url}` };
  }
  const authHost = authArg.toLowerCase();
  const isAuthHost = (hostname: string): boolean => hostname === authHost || hostname.endsWith(`.${authHost}`);
  if (isAuthHost(site.hostname)) return { code: EXIT_USAGE, message: `認証の画面のホストに、サイトのホストかその上位のドメインを渡している: ${authHost}` };

  let current = site;
  let status: number;
  for (let hops = 0; ; hops++) {
    let res: Response;
    try {
      res = await fetch(current, { redirect: "manual" });
    } catch (error) {
      return { code: EXIT_USAGE, message: `要求が失敗した: ${current.href}\n${errorMessage(error)}` };
    }
    if ((await res.text()).includes(marker)) return { code: EXIT_UNPROTECTED, message: `保護されていない: ${current.href} の応答に保護した中身がある` };
    status = res.status;
    const location = status >= HTTP_REDIRECT_MIN && status < HTTP_REDIRECT_END ? res.headers.get("location") : null;
    if (!location) break;
    if (hops >= MAX_REDIRECTS) return { code: EXIT_USAGE, message: `リダイレクトが ${MAX_REDIRECTS} 回を超えた: ${site.href}` };
    current = new URL(location, current);
  }

  if (current.hostname === site.hostname) return { code: EXIT_UNPROTECTED, message: `保護されていない: ${site.href} が認証の画面へリダイレクトしない（ステータス ${status}）` };
  if (!isAuthHost(current.hostname)) return { code: EXIT_UNPROTECTED, message: `保護されていない: ${site.href} が ${authHost} の認証の画面へリダイレクトしない（着いた先 ${current.href}）` };
  return { code: 0, message: `保護されている: ${site.href} -> ${current.origin}${current.pathname}` };
}

process.exitCode = await main();
