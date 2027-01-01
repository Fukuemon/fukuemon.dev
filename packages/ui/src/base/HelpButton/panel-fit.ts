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
  // constraint: 下の帯か記事のバーが下端を覆う分には、説明を伸ばさない
  const covered =
    Number.parseFloat(getComputedStyle(root).getPropertyValue("--app-pane-tabs-bar-room")) || 0;
  const room =
    placement === "top"
      ? anchor.top - viewport.offsetTop
      : viewport.offsetTop + viewport.height - covered - anchor.bottom;
  // constraint: 拡大中は余りが 1 行より小さくなることがあり、表示領域を動かせば全文が読めるので、高さは制限しない
  if (!isPinchZoomed(viewport.scale)) panel.style.maxHeight = `${Math.max(0, room - gap - gap)}px`;
  panel.style.maxWidth = `${Math.max(0, anchor.right - viewport.offsetLeft - gap)}px`;
}

/** 最前面の層に出せるブラウザでは、説明を出す。出せないブラウザでは、ボタンを基準にした CSS の位置のままにする。 */
function showInTopLayer(panel: HTMLElement): boolean {
  if (typeof panel.showPopover !== "function") return false;
  // constraint: manual にする。auto は、Escape キーと外の押下で閉じる動きをブラウザが足し、開閉の状態とずれる
  panel.popover = "manual";
  panel.showPopover();
  return true;
}

/** 最前面の層の説明を、ボタンの下か上に、右端をそろえて置く。ボタンとの間は CSS の margin が持つ。 */
function placePanel(root: HTMLElement, panel: HTMLElement, placement: "bottom" | "top"): void {
  const anchor = root.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  // constraint: right と bottom で置かない。基準の幅と高さは、ページが横に広がる端末や、ブラウザの帯が伸び縮みする端末で、ボタンの座標の基準とずれる
  panel.style.left = `${anchor.right - width}px`;
  const top =
    placement === "top"
      ? anchor.top - Number.parseFloat(getComputedStyle(panel).marginBottom) - height
      : anchor.bottom;
  panel.style.top = `${top}px`;
}

/** 最前面の層の説明をボタンに追従させ、止める関数を返す。 */
function followAnchor(root: HTMLElement, panel: HTMLElement, place: () => void): () => void {
  let last = "";
  let frame = 0;
  // constraint: ペインを送る操作やキーボードの帯の出し入れは、resize を起こさずにボタンを動かすので、描画のたびに比べる
  const follow = () => {
    const { top, right, bottom } = root.getBoundingClientRect();
    const next = [top, right, bottom, panel.offsetHeight].join();
    if (next !== last) {
      last = next;
      place();
    }
    frame = requestAnimationFrame(follow);
  };
  follow();
  return () => cancelAnimationFrame(frame);
}

/**
 * 開いた説明が画面の外へ出ないように高さと幅の上限を付け、画面の大きさが変わるたびに付け直す。
 * ピンチで拡大している間は付け直さない。拡大している間に開いたときは、高さの上限を付けず、拡大を戻すと付ける。
 * 説明は、隣の要素に覆われないように、使えるブラウザでは最前面の層に出し、ボタンに追従させる。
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
  const topLayer = showInTopLayer(panel);
  const place = () => {
    if (topLayer) placePanel(root, panel, placement);
  };
  const fit = () => {
    fitPanel(root, panel, viewport, placement);
    place();
    onFit(panel.scrollHeight > panel.clientHeight);
  };
  fit();
  const stopFollowing = topLayer ? followAnchor(root, panel, place) : undefined;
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
    stopFollowing?.();
    panel.removeAttribute("popover");
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", refit);
    viewport.removeEventListener("resize", refit);
  };
}
