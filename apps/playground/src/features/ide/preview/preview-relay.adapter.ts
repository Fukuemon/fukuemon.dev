/**
 * 中継のページに url を開かせ、中継のページの中のプレビューが読み込まれるたびに onLoaded を呼ぶ。返す関数を呼ぶと、知らせを受けるのをやめる。
 * ツールのページは `{ type: "preview:open", url }` を送り、中継のページは `{ type: "preview:loaded" }` を返す（apps/preview/DesignDoc.md の「PortFrame と中継ページの読み込み」）。
 * 中継のページの窓と origin の両方が一致するメッセージだけを受ける。
 */
export function openThroughRelay(
  relayWindow: Window,
  { relayUrl, url }: { relayUrl: string; url: string },
  onLoaded: () => void,
): () => void {
  const relayOrigin = new URL(relayUrl).origin;
  const receive = ({ source, origin, data }: MessageEvent<unknown>) => {
    if (source !== relayWindow || origin !== relayOrigin) return;
    if (typeof data !== "object" || data === null || !("type" in data)) return;
    if (data.type === "preview:loaded") onLoaded();
  };
  globalThis.addEventListener("message", receive);
  relayWindow.postMessage({ type: "preview:open", url }, relayOrigin);
  return () => globalThis.removeEventListener("message", receive);
}
