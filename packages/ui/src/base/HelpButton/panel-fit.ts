import { isPinchZoomed } from "../../platform/keyboard";

/** 説明の高さと幅の上限を、見えている領域のうち、開く向きの余りにする。画面の端との間は、ボタンとの間と同じだけ空ける。ピンチで拡大している間は、高さの上限を付けない。 */
function fitPanel(
  root: HTMLElement,
  panel: HTMLElement,
  viewport: VisualViewport,
  placement: "bottom" | "top",
): void {
  const anchor = root.getBoundingClientRect();
  const style = getComputedStyle(panel);
  const gap = Number.parseFloat(placement === "top" ? style.marginBottom : style.marginTop);
  const room =
    placement === "top"
      ? anchor.top - viewport.offsetTop
      : viewport.offsetTop + viewport.height - anchor.bottom;
  // constraint: 拡大中は余りが 1 行より小さくなることがあり、表示領域を動かせば全文が読めるので、高さは制限しない
  if (!isPinchZoomed(viewport.scale)) panel.style.maxHeight = `${Math.max(0, room - gap - gap)}px`;
  panel.style.maxWidth = `${Math.max(0, anchor.right - viewport.offsetLeft - gap)}px`;
}

/**
 * 開いた説明が画面の外へ出ないように高さと幅の上限を付け、画面の大きさが変わるたびに付け直す。
 * ピンチで拡大している間は付け直さない。拡大している間に開いたときは、高さの上限を付けず、拡大を戻すと付ける。
 *
 * @param onFit - 上限を付けるたびに、説明の中を縦に送れるかを渡す
 * @returns 監視を止める関数。`visualViewport` が無いブラウザでは undefined
 */
export function watchPanelFit(
  root: HTMLElement,
  panel: HTMLElement,
  placement: "bottom" | "top",
  onFit: (scrollable: boolean) => void,
): (() => void) | undefined {
  const viewport = window.visualViewport;
  if (!viewport) return undefined;
  const fit = () => {
    fitPanel(root, panel, viewport, placement);
    onFit(panel.scrollHeight > panel.clientHeight);
  };
  fit();
  let frame = 0;
  // constraint: resize の時点では、呼ぶ側の配置の組み替えが済んでいないので、次の描画の前に測る
  const refit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!isPinchZoomed(viewport.scale)) fit();
    });
  };
  window.addEventListener("resize", refit);
  viewport.addEventListener("resize", refit);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", refit);
    viewport.removeEventListener("resize", refit);
  };
}
