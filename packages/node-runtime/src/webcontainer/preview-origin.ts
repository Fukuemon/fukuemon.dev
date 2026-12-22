/**
 * メッセージを送ったページの origin から、そのページを返したポートを求める。
 * 待ち受けているポートの URL と同じ origin のものだけを返し、ほかの iframe とウィンドウからのメッセージには undefined を返す。
 */
export function portOfOrigin(
  open: ReadonlyMap<number, string>,
  origin: string,
): number | undefined {
  for (const [port, url] of open) {
    if (URL.canParse(url) && new URL(url).origin === origin) return port;
  }
  return undefined;
}

/** WebContainers の attachPreview。プレビューのメッセージは origin で見分けるので、iframe の窓には触れず、何もしない解除の関数を返す。 */
export const ignorePreviewFrame = (_port: number, _contentWindow: MessageEventSource) => () =>
  undefined;
