import { type RefObject, useLayoutEffect } from "react";

import { floatOffset } from "./float-offset.logic";

const AVOID = '[data-toast-avoid="bottom"]';
/** ボタンの下に隠れないように、下端に余白を足す要素 */
const INSET = "[data-float-inset]";
const INSET_PROPERTY = "--float-inset";

const avoidElements = () => [...document.querySelectorAll<HTMLElement>(AVOID)];

const visibleRows = (float: HTMLElement) =>
  avoidElements().filter(
    (element) =>
      element !== float &&
      // constraint: jsdom は checkVisibility を持たない
      (typeof element.checkVisibility !== "function" ||
        element.checkVisibility({ visibilityProperty: true })),
  );

/** float を行の上に置く処理を始め、止める関数を返す。止めると、足した余白を戻す。 */
const follow = (anchor: HTMLElement, float: HTMLElement) => {
  const observed = new Set<Element>();
  // constraint: ブラウザは style の小数を丸めて返すので、読み返さずに最後に書いた値と比べる。同じ値を書くと、下の MutationObserver が測り直し続ける
  const writtenInsets = new WeakMap<HTMLElement, string>();
  let writtenOffset: string | undefined;
  /** 余白を持つ要素の下端とボタンの上端の差を、その要素の余白にする。ボタンが無いときは戻す。 */
  const applyInsets = (buttonTop: number | undefined) => {
    for (const element of document.querySelectorAll<HTMLElement>(INSET)) {
      const { bottom, height } = element.getBoundingClientRect();
      // constraint: 余白を外側に足す要素は下端が上がるので、足した分を戻して比べる
      const base = bottom + Number.parseFloat(getComputedStyle(element).marginBottom || "0");
      const covered = buttonTop === undefined || height === 0 ? 0 : base - buttonTop;
      const next = covered > 0 ? `${covered}px` : "";
      if ((writtenInsets.get(element) ?? "") === next) continue;
      writtenInsets.set(element, next);
      element.style.setProperty(INSET_PROPERTY, next);
    }
  };
  // constraint: jsdom は ResizeObserver を持たない
  const resizeObserver =
    typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => schedule());
  const observe = (rows: readonly Element[]) => {
    const current = new Set<Element>([anchor, float, ...avoidElements()]);
    for (const element of observed) {
      if (current.has(element)) continue;
      observed.delete(element);
      resizeObserver?.unobserve(element);
    }
    for (const element of [anchor, float, ...rows]) {
      if (observed.has(element)) continue;
      observed.add(element);
      resizeObserver?.observe(element);
    }
  };
  const place = () => {
    const rows = visibleRows(float);
    observe(rows);
    const box = float.getBoundingClientRect();
    if (box.width === 0) return applyInsets(undefined);
    const gap = Number.parseFloat(getComputedStyle(float).insetInlineEnd);
    const anchorTop = anchor.getBoundingClientRect().top;
    const offset = floatOffset({
      anchorTop,
      left: box.left,
      right: box.right,
      height: box.height,
      gap,
      rows: rows.map((row) => row.getBoundingClientRect()),
    });
    const next = `${offset}px`;
    if (writtenOffset !== next) {
      writtenOffset = next;
      float.style.insetBlockEnd = next;
    }
    applyInsets(anchorTop - offset - box.height);
  };
  let frame: number | undefined;
  function schedule() {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      place();
    });
  }
  const mutationObserver = new MutationObserver(schedule);
  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-toast-avoid", "style", "hidden", "class"],
  });
  window.addEventListener("resize", schedule);
  // constraint: 結果のページ送りの行は、送る要素の中にあるので、scroll でも測り直す
  document.addEventListener("scroll", schedule, { capture: true, passive: true });
  place();
  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    mutationObserver.disconnect();
    applyInsets(undefined);
    resizeObserver?.disconnect();
    window.removeEventListener("resize", schedule);
    document.removeEventListener("scroll", schedule, { capture: true });
  };
};

/** float に子の要素がある間だけ follow を動かす。返す関数で全ての監視を止める。 */
const followWhileShown = (anchor: HTMLElement, float: HTMLElement) => {
  let stop: (() => void) | undefined;
  const sync = () => {
    if (float.firstElementChild) {
      stop ??= follow(anchor, float);
      return;
    }
    stop?.();
    stop = undefined;
  };
  let frame: number | undefined;
  // constraint: ボタンが出た直後は Toast の置き場がまだ監視を始めていないので、次のフレームで置く。同じ描画の中で置くと Toast がボタンに重なる
  // constraint: ResizeObserver で幅の変化を見ると、置くのがさらに 1 フレーム遅れ、ボタンが行に重なって見える
  const presenceObserver = new MutationObserver(() => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      sync();
    });
  });
  presenceObserver.observe(float, { childList: true });
  sync();
  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    presenceObserver.disconnect();
    stop?.();
  };
};

/**
 * float を、下端の操作の行（`data-toast-avoid="bottom"`）に重ならない高さに置く。行の出入り、大きさ、スクロールに追従する。
 * float の下に来る `data-float-inset` の要素には、その高さを `--float-inset` として渡し、float の中身が無くなれば戻す。
 * float に子の要素が無い間は、子の出入りだけを見て、測らない。
 *
 * @param anchorRef - 位置の基準にする、動かない要素
 * @param floatRef - 位置を替える要素
 */
export function useFloatAboveRows(
  anchorRef: RefObject<HTMLElement | null>,
  floatRef: RefObject<HTMLElement | null>,
): void {
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const float = floatRef.current;
    return anchor && float ? followWhileShown(anchor, float) : undefined;
  }, [anchorRef, floatRef]);
}
