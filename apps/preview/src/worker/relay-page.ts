import { RELAY_SCRIPT_PATH } from "../protocol";

/**
 * 中継のページの HTML を作る。
 * スクリプトは、iframe の後ろに同期で置く。ページの load より前に、message の受信を登録するためである。
 *
 * @param toolOrigin メッセージを受けるツールのページの origin
 * @returns HTML の文書
 */
export function relayPage(toolOrigin: string): string {
  const escaped = toolOrigin.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<!doctype html>
<html lang="ja" data-tool-origin="${escaped}">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>プレビュー</title>
<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block}</style>
</head>
<body>
<iframe id="preview" title="プレビュー"></iframe>
<script src="${RELAY_SCRIPT_PATH}"></script>
</body>
</html>
`;
}
