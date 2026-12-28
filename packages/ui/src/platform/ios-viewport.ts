/** iOS と iPadOS を見分けるのに使う、ブラウザの情報。`navigator` をそのまま渡せる。 */
export type DeviceInfo = {
  userAgent: string;
  maxTouchPoints: number;
  /** WebKit のブラウザは、どれも `Apple Computer, Inc.` を返す。 */
  vendor: string;
};

/**
 * iOS か iPadOS の WebKit のブラウザなら true を返す。UA を偽るほかのエンジンのブラウザを外すため、vendor も見る。
 * iPadOS の Safari は、標準の設定で Mac の Safari と同じ UA を名乗るので、Macintosh を名乗り触る点を 2 つ以上持つものを iPadOS とみなす。
 *
 * @param device - ブラウザの情報。`navigator` を渡せる
 * @returns iOS か iPadOS の WebKit のブラウザなら `true`、ほかは `false`
 * @example
 * ```tsx
 * const isIos = isAppleTouchDevice(navigator);
 * ```
 */
export const isAppleTouchDevice = ({ userAgent, maxTouchPoints, vendor }: DeviceInfo) =>
  vendor === "Apple Computer, Inc." &&
  (/\b(iPhone|iPad|iPod)\b/.test(userAgent) ||
    (/\bMacintosh\b/.test(userAgent) && maxTouchPoints > 1));

/**
 * iOS と iPadOS のときだけ、viewport の指定に `maximum-scale=1` を足し、16px 未満の入力欄にフォーカスしたときの自動の拡大を止める。
 * iOS 10 からの Safari はピンチズームを止めない。Android の Chrome はピンチズームも止めるので、ほかの端末では何もしない（docs/adr/no-input-zoom-on-ios.md）。
 * ページの読み込みの初めに 1 回呼ぶ。
 *
 * @param doc - viewport の指定を書き換える文書
 * @param device - 端末を見分ける情報
 * @example
 * ```tsx
 * limitIosInputZoom();
 * ```
 */
export function limitIosInputZoom(doc: Document = document, device: DeviceInfo = navigator) {
  if (!isAppleTouchDevice(device)) return;
  const meta = doc.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta || /maximum-scale/.test(meta.content)) return;
  meta.content = `${meta.content}, maximum-scale=1`;
}
