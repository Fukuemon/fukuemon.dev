import type { RefObject } from "react";

/** 置き場の計算で扱う矩形。 */
export type PlacementRect = Readonly<{
  left: number;
  right: number;
  top: number;
  bottom: number;
}>;

/** 避ける要素の単純な指定。要素、Ref、または CSS セレクタ。 */
type ToastAvoidElementTarget = HTMLElement | RefObject<HTMLElement | null> | string;

/** 避ける矩形と監視対象の要素をまとめて渡す指定。 */
type ToastAvoidRectResolver = Readonly<{
  /** 大きさや属性の変化を監視する要素。 */
  observe?: readonly ToastAvoidElementTarget[] | undefined;
  /** 現在見えている避ける矩形を返す。 */
  getRects: () => readonly PlacementRect[];
}>;

/** Toast の置き場から避ける要素の指定。要素、Ref、CSS セレクタ、または矩形を返す指定。 */
export type ToastAvoidTarget = ToastAvoidElementTarget | ToastAvoidRectResolver;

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
const BOTH_SIDES = 2;
const HALF = 2;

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
function isVisibleObstacle(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  if (typeof element.checkVisibility === "function") {
    if (!element.checkVisibility({ visibilityProperty: true })) return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

const isRectResolver = (target: ToastAvoidTarget): target is ToastAvoidRectResolver =>
  typeof target === "object" && target !== null && "getRects" in target;

const elementsFromSimpleTarget = (target: ToastAvoidElementTarget): readonly HTMLElement[] => {
  if (typeof target === "string") {
    return [...document.querySelectorAll<HTMLElement>(target)];
  }
  if (target instanceof HTMLElement) return [target];
  return target.current === null ? [] : [target.current];
};

const elementsFromTarget = (target: ToastAvoidTarget): readonly HTMLElement[] => {
  if (isRectResolver(target)) {
    return target.observe === undefined ? [] : target.observe.flatMap(elementsFromSimpleTarget);
  }
  return elementsFromSimpleTarget(target);
};

/**
 * 指定された対象と `data-toast-avoid` 属性から、現在 DOM にある障害物の要素を集める。
 *
 * @param role - 避ける役割（bottom / top / interactive）
 * @param targets - 使う側が props で渡した対象
 * @returns 重複を除いた要素の配列
 */
function collectObstacleElements(
  role: "bottom" | "top" | "interactive",
  targets?: readonly ToastAvoidTarget[],
): readonly HTMLElement[] {
  const fromAttribute = [...document.querySelectorAll<HTMLElement>(`[data-toast-avoid="${role}"]`)];
  const fromProps = targets === undefined ? [] : targets.flatMap(elementsFromTarget);
  return [...new Set([...fromAttribute, ...fromProps])];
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
  targets?: readonly ToastAvoidTarget[],
): readonly PlacementRect[] {
  const fromAttribute = [...document.querySelectorAll<HTMLElement>(`[data-toast-avoid="${role}"]`)];
  const directElements =
    targets === undefined
      ? []
      : targets
          .filter((target): target is ToastAvoidElementTarget => !isRectResolver(target))
          .flatMap(elementsFromSimpleTarget);
  const elementRects = [...new Set([...fromAttribute, ...directElements])]
    .filter(isVisibleObstacle)
    .map((element) => toPlacementRect(element.getBoundingClientRect()));
  const resolvedRects =
    targets === undefined
      ? []
      : targets
          .filter(isRectResolver)
          .flatMap((resolver) => resolver.getRects())
          .filter((rect) => rect.right > rect.left && rect.bottom > rect.top);
  return [...elementRects, ...resolvedRects];
}

type VerticalCandidate = Readonly<{
  top: number;
  zone: "bottom" | "top";
}>;

const deduplicateNumbers = (values: readonly number[]): readonly number[] => [...new Set(values)];

/**
 * Toast の幅、水平位置、上下位置（避ける要素の間の空きを下から順に探して選ぶ）を計算する。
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
  const availableBoundsWidth = Math.max(
    0,
    bounds.right - bounds.left - MOBILE_SIDE_MARGIN_PX * BOTH_SIDES,
  );
  const maxWidth = isWide
    ? Math.min(DESKTOP_MAX_WIDTH_PX, availableBoundsWidth)
    : Math.max(0, viewportWidth - MOBILE_SIDE_MARGIN_PX * BOTH_SIDES);
  const fullWidth = !isWide && !isShort;
  const effectiveWidth = fullWidth ? maxWidth : Math.min(toastWidth || maxWidth, maxWidth);

  const rawLeft = isWide
    ? bounds.left + (bounds.right - bounds.left - effectiveWidth) / HALF
    : (viewportWidth - effectiveWidth) / HALF;
  const maxLeft = Math.max(
    MOBILE_SIDE_MARGIN_PX,
    viewportWidth - effectiveWidth - MOBILE_SIDE_MARGIN_PX,
  );
  const left = Math.min(Math.max(MOBILE_SIDE_MARGIN_PX, rawLeft), maxLeft);

  const inColumn = (rect: PlacementRect) => rect.left < left + effectiveWidth && rect.right > left;

  const bottomInColumn = bottomObstacles.filter(inColumn);
  const interactiveInColumn = interactiveObstacles.filter(inColumn);
  const topInColumn = topObstacles
    .filter(inColumn)
    .filter((rect) => rect.top < viewportHeight * TOP_BAND_MAX_RATIO);

  const minTop = Math.max(TOP_GAP_PX, bounds.top + TOP_GAP_PX);
  const effectiveBottom = Math.min(bounds.bottom, viewportHeight);
  const maxTop = Math.max(minTop, effectiveBottom - toastHeight - BOTTOM_GAP_PX);
  const roofTop = Math.max(bounds.top, ...topInColumn.map((rect) => rect.bottom)) + TOP_GAP_PX;

  const allAvoidRects = [...bottomInColumn, ...interactiveInColumn, ...topInColumn];
  const countOverlaps = (candidateTop: number): number => {
    const box: PlacementRect = {
      left,
      right: left + effectiveWidth,
      top: candidateTop,
      bottom: candidateTop + toastHeight,
    };
    return allAvoidRects.filter((rect) => rectsOverlap(box, rect)).length;
  };

  const fitsInBounds = (candidateTop: number): boolean =>
    candidateTop >= minTop && candidateTop <= maxTop;

  const bottomAnchorTops = deduplicateNumbers(
    [effectiveBottom, ...bottomInColumn.map((rect) => rect.top)].sort(
      (first, second) => second - first,
    ),
  )
    .map((anchor) => anchor - BOTTOM_GAP_PX - toastHeight)
    .filter(fitsInBounds);

  const belowObstacleTops = deduplicateNumbers(
    [...bottomInColumn, ...interactiveInColumn]
      .map((rect) => rect.bottom + TOP_GAP_PX)
      .sort((first, second) => second - first),
  ).filter(fitsInBounds);

  const orderedCandidates: VerticalCandidate[] = [
    ...bottomAnchorTops.map((top): VerticalCandidate => ({ top, zone: "bottom" })),
    ...(fitsInBounds(roofTop) ? [{ top: roofTop, zone: "top" as const }] : []),
    ...belowObstacleTops.map((top): VerticalCandidate => ({ top, zone: "bottom" })),
  ];

  const nonOverlapping = orderedCandidates.find((candidate) => countOverlaps(candidate.top) === 0);
  if (nonOverlapping !== undefined) {
    return {
      left,
      top: nonOverlapping.top,
      maxWidth,
      fullWidth,
      zone: nonOverlapping.zone,
    };
  }

  const clampedRoofTop = Math.min(Math.max(minTop, roofTop), maxTop);
  const fallbackCandidates: VerticalCandidate[] = [
    { top: clampedRoofTop, zone: "top" },
    ...orderedCandidates,
  ];
  let best = fallbackCandidates[0] ?? { top: clampedRoofTop, zone: "top" as const };
  let bestOverlaps = countOverlaps(best.top);
  for (const candidate of fallbackCandidates) {
    const overlaps = countOverlaps(candidate.top);
    if (overlaps < bestOverlaps) {
      best = candidate;
      bestOverlaps = overlaps;
    }
  }

  return {
    left,
    top: best.top,
    maxWidth,
    fullWidth,
    zone: best.zone,
  };
}

type ObserveToastPlacementInput = Readonly<{
  viewportRef: RefObject<HTMLElement | null>;
  boundsRef?: RefObject<HTMLElement | null> | undefined;
  avoidBottom?: readonly ToastAvoidTarget[] | undefined;
  avoidTop?: readonly ToastAvoidTarget[] | undefined;
  avoidInteractive?: readonly ToastAvoidTarget[] | undefined;
  measure: () => void;
}>;

const collectObservedSet = (input: ObserveToastPlacementInput): ReadonlySet<HTMLElement> => {
  const next = new Set<HTMLElement>();
  if (input.viewportRef.current !== null) next.add(input.viewportRef.current);
  if (input.boundsRef?.current !== null && input.boundsRef?.current !== undefined) {
    next.add(input.boundsRef.current);
  }
  const roles: readonly ("bottom" | "top" | "interactive")[] = ["bottom", "top", "interactive"];
  const targetsByRole = {
    bottom: input.avoidBottom,
    top: input.avoidTop,
    interactive: input.avoidInteractive,
  };
  for (const role of roles) {
    for (const element of collectObstacleElements(role, targetsByRole[role])) {
      next.add(element);
    }
  }
  return next;
};

const syncObservedElements = (
  observer: ResizeObserver | undefined,
  observed: Set<HTMLElement>,
  next: ReadonlySet<HTMLElement>,
): void => {
  if (observer === undefined) return;
  for (const element of observed) {
    if (!next.has(element)) {
      observer.unobserve(element);
      observed.delete(element);
    }
  }
  for (const element of next) {
    if (!observed.has(element)) {
      observer.observe(element);
      observed.add(element);
    }
  }
};

/**
 * 避ける要素・基準枠・スクロール・ビューポート・visualViewport の変化を監視し、1 フレームに 1 回へまとめて再計測する。
 *
 * @param input - Toast の要素、基準枠、避ける対象、計測関数
 * @returns 全ての監視とフレーム予約を解除する関数
 */
export function observeToastPlacement(input: ObserveToastPlacementInput): () => void {
  let rafId: number | undefined;
  const observed = new Set<HTMLElement>();
  const refreshObserved = () =>
    syncObservedElements(resizeObserver, observed, collectObservedSet(input));

  const scheduleMeasure = () => {
    if (rafId !== undefined) return;
    rafId = requestAnimationFrame(() => {
      rafId = undefined;
      refreshObserved();
      input.measure();
    });
  };

  const resizeObserver =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : undefined;
  refreshObserved();
  input.measure();

  const mutationObserver =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver((records) => {
          const node = input.viewportRef.current;
          if (!records.some((record) => node === null || !node.contains(record.target))) return;
          refreshObserved();
          scheduleMeasure();
        })
      : undefined;
  if (mutationObserver !== undefined && document.body !== null) {
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-toast-avoid", "style", "hidden", "class"],
    });
  }

  const visualViewport = window.visualViewport;
  window.addEventListener("resize", scheduleMeasure);
  document.addEventListener("scroll", scheduleMeasure, { capture: true, passive: true });
  visualViewport?.addEventListener("resize", scheduleMeasure);
  visualViewport?.addEventListener("scroll", scheduleMeasure);

  return () => {
    if (rafId !== undefined) cancelAnimationFrame(rafId);
    window.removeEventListener("resize", scheduleMeasure);
    document.removeEventListener("scroll", scheduleMeasure, { capture: true });
    visualViewport?.removeEventListener("resize", scheduleMeasure);
    visualViewport?.removeEventListener("scroll", scheduleMeasure);
    mutationObserver?.disconnect();
    resizeObserver?.disconnect();
    observed.clear();
  };
}
