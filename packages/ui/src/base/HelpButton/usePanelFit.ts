import { type RefObject, useLayoutEffect, useState } from "react";

import { isPinchZoomed } from "../../platform/keyboard";

type PanelFitOptions = {
  isOpen: boolean;
  placement: "bottom" | "top";
  /** 説明の位置の基準になる、ボタンを囲む要素。 */
  rootRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLElement | null>;
};

/** 説明の高さと幅の上限を、見えている領域のうち、開く向きの余りにする。画面の端との間は、ボタンとの間と同じだけ空ける。 */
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
  panel.style.maxHeight = `${Math.max(0, room - gap * 2)}px`;
  panel.style.maxWidth = `${Math.max(0, anchor.right - viewport.offsetLeft - gap)}px`;
}

/**
 * 開いた説明が画面の外へ出ないように、高さと幅の上限を付ける。開いたときと、画面の大きさが変わったときに計算する。
 * ピンチで拡大している間は、画面の大きさが変わっても計算し直さない。
 *
 * @returns 上限に届いて、説明の中を縦に送れるか
 */
export function usePanelFit({ isOpen, placement, rootRef, panelRef }: PanelFitOptions): boolean {
  const [scrollable, setScrollable] = useState(false);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    const viewport = window.visualViewport;
    if (!isOpen || !root || !panel || !viewport) return;
    const fit = () => {
      fitPanel(root, panel, viewport, placement);
      setScrollable(panel.scrollHeight > panel.clientHeight);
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
  }, [isOpen, placement, rootRef, panelRef]);

  return scrollable;
}
