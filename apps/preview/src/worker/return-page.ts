import { SCOPE_PATH } from "../protocol";

/**
 * 親の中継のページの番号を読み、今の URL をそのポートの下へ置き換えるスクリプト。
 * 要求の値は埋め込まない。親が `/__relay/<port>` でないときと、親を読めないときは何もしない。
 */
export const RETURN_SCRIPT = `(() => {
  let match;
  try {
    match = /^\\/__relay\\/(\\d{1,5})$/.exec(window.parent.location.pathname);
  } catch {
    return;
  }
  const port = Number(match?.[1]);
  if (!(port >= 1 && port <= 65535)) return;
  location.replace("${SCOPE_PATH}" + port + location.pathname + location.search + location.hash);
})();`;

/**
 * Referer でポートが決まらない遷移に返す HTML を作る。
 *
 * @returns HTML の文書
 */
export function returnPage(): string {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>プレビュー</title>
</head>
<body>
<script>${RETURN_SCRIPT}</script>
</body>
</html>
`;
}
