import type { RefObject } from "react";

/** 置き場の計算で扱う矩形。 */
export type PlacementRect = Readonly<{
  left: number;
  right: number;
  top: number;
  bottom: number;
}>;

/** Toast の置き場から避ける要素の指定。要素、Ref、または使う側が渡す CSS セレクタ。 */
export type ToastAvoidTarget = HTMLElement | RefObject<HTMLElement | null> | string;

/** 計算した Toast の表示位置と幅（px）。 */
export type ComputedToastPlacement = Readonly<{
  left: number;
  top: number;
  maxWidth: number;
  fullWidth: boolean;
  zone: "bottom" | "top";
}>;

const DESKTOP_BREAKPOINT_PX = 768;
const DESKTOP_MAX_WIDTH_PX = 520;
const MOBILE_SIDE_MARGIN_PX = 10;
const BOTTOM_GAP_PX = 10;
const TOP_GAP_PX = 8;
const TOP_BAND_MAX_RATIO = 0.45;

const rectsOverlap = (first: PlacementRect, second: PlacementRect): boolean =>
  first.left < second.right &&
  second.left < first.right &&
  first.top < second.bottom &&
  second.top < first.bottom;

const toPlacementRect = (rect: DOMRectReadOnly): PlacementRect => ({
  left: rect.left,
  right: rect.right,
  top: rect.top,
  bottom: rect.bottom,
});

/**
 * 要素が画面上で描画されていて面積を持つかを判定する。
 *
 * @param element - 確認する要素
 * @returns 描画されている場合は `true`
 */
export function isVisibleObstacle(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  if (typeof element.checkVisibility === "function") {
    if (!element.checkVisibility({ visibilityProperty: true })) return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * 指定された対象と `data-toast-avoid` 属性から、見えている障害物の矩形を集める。
 *
 * @param role - 避ける役割（bottom / top / interactive）
 * @param targets - 使う側が props で渡した対象
 * @returns 見えている矩形の配列
 */
export function collectObstacleRects(
  role: "bottom" | "top" | "interactive",
  targets?: readonly ToastAvoidTarget[] | undefined,
): readonly PlacementRect[] {
  const seen = new Set<HTMLElement>();
  const add = (element: HTMLElement | null | undefined) => {
    if (
      element !== null &&
      element !== undefined &&
      !seen.has(element) &&
      isVisibleObstacle(element)
    ) {
      seen.add(element);
    }
  };
  for (const element of document.querySelectorAll<HTMLElement>(`[data-toast-avoid="${role}"]`)) {
    add(element);
  }
  if (targets !== undefined) {
    for (const target of targets) {
      if (typeof target === "string") {
        for (const element of document.querySelectorAll<HTMLElement>(target)) add(element);
      } else if (target instanceof HTMLElement) {
        add(target);
      } else {
        add(target.current);
      }
    }
  }
  return [...seen].map((element) => toPlacementRect(element.getBoundingClientRect()));
}

/**
 * Toast の幅、水平位置、上下位置（下端の要素の上、重なる場合は上の帯の下）を計算する。
 *
 * @param input - ビューポート、作業領域、Toast の実寸、避ける矩形群、自動消去かどうか
 * @returns 計算した配置
 */
export function computeToastPlacement(input: {
  viewportWidth: number;
  viewportHeight: number;
  bounds?: PlacementRect | undefined;
  toastWidth: number;
  toastHeight: number;
  isShort: boolean;
  bottomObstacles: readonly PlacementRect[];
  topObstacles: readonly PlacementRect[];
  interactiveObstacles: readonly PlacementRect[];
}): ComputedToastPlacement {
  const {
    viewportWidth,
    viewportHeight,
    toastWidth,
    toastHeight,
    isShort,
    bottomObstacles,
    topObstacles,
    interactiveObstacles,
  } = input;
  const bounds: PlacementRect = input.bounds ?? {
    left: 0,
    right: viewportWidth,
    top: 0,
    bottom: viewportHeight,
  };
  const isWide = viewportWidth >= DESKTOP_BREAKPOINT_PX;
  const availableBoundsWidth = Math.max(0, bounds.right - bounds.left - MOBILE_SIDE_MARGIN_PX * 2);
  const maxWidth = isWide
    ? Math.min(DESKTOP_MAX_WIDTH_PX, availableBoundsWidth)
    : Math.max(0, viewportWidth - MOBILE_SIDE_MARGIN_PX * 2);
  const fullWidth = !isWide && !isShort;
  const effectiveWidth = fullWidth ? maxWidth : Math.min(toastWidth || maxWidth, maxWidth);

  const rawLeft = isWide
    ? bounds.left + (bounds.right - bounds.left - effectiveWidth) / 2
    : (viewportWidth - effectiveWidth) / 2;
  const maxLeft = Math.max(
    MOBILE_SIDE_MARGIN_PX,
    viewportWidth - effectiveWidth - MOBILE_SIDE_MARGIN_PX,
  );
  const left = Math.min(Math.max(MOBILE_SIDE_MARGIN_PX, rawLeft), maxLeft);

  const inColumn = (rect: PlacementRect) => rect.left < left + effectiveWidth && rect.right > left;

  const bottomTops = bottomObstacles.filter(inColumn).map((rect) => rect.top);
  const floorBase = Math.min(bounds.bottom, ...bottomTops);
  const floorTop = floorBase - BOTTOM_GAP_PX - toastHeight;

  const topBottoms = topObstacles
    .filter(inColumn)
    .filter((rect) => rect.top < viewportHeight * TOP_BAND_MAX_RATIO)
    .map((rect) => rect.bottom);
  const roofTop = Math.max(bounds.top, ...topBottoms) + TOP_GAP_PX;

  const keepRects = [...interactiveObstacles, ...bottomObstacles];
  const countOverlaps = (candidateTop: number) => {
    const box: PlacementRect = {
      left,
      right: left + effectiveWidth,
      top: candidateTop,
      bottom: candidateTop + toastHeight,
    };
    return keepRects.filter((rect) => rectsOverlap(box, rect)).length;
  };

  const floorFits = floorTop >= bounds.top + TOP_GAP_PX;
  const chooseBottom = floorFits && countOverlaps(floorTop) <= countOverlaps(roofTop);
  const chosenTop = chooseBottom ? floorTop : roofTop;
  const maxTop = Math.max(TOP_GAP_PX, viewportHeight - toastHeight - BOTTOM_GAP_PX);
  const top = Math.min(Math.max(TOP_GAP_PX, chosenTop), maxTop);

  return {
    left,
    top,
    maxWidth,
    fullWidth,
    zone: chooseBottom ? "bottom" : "top",
  };
}
