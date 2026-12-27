import { spotAt, floorPointAt } from "./garden-koi.logic";
import { type ScrollPose } from "./scroll-camera.logic";

type Point = Readonly<{ x: number; y: number }>;

/** 押し始め（pointerdown）の位置と、その時の状態 */
export type PressStart = Readonly<
  Point & {
    pointerType: string;
    /** popover が開いていた。面の外を押して閉じる操作は、click の時点では閉じた後になる */
    popoverOpen: boolean;
    /** 始点が、反応しない要素の中だった */
    blocked: boolean;
  }
>;

/** 押し始めから click までに動いてよい距離（px）。超えたら、なぞりか文字の選択とみなす */
const SLOP_PX = { mouse: 3, other: 10 } as const;

/** 押し始めの無い click を、押す操作にするか */
const ACCEPTS_CLICK_WITHOUT_START = false;

/**
 * 押し始めから、なぞりか文字の選択とみなす距離を超えて離れたかを返す。
 * @param start 押し始め
 * @param at 今のポインターの位置
 * @example
 * ```ts
 * const start = { x: 0, y: 0, pointerType: "mouse", popoverOpen: false, blocked: false };
 * exceedsSlop(start, { x: 4, y: 0 }); // true
 * ```
 */
export function exceedsSlop(start: PressStart, at: Point): boolean {
  const slop = start.pointerType === "mouse" ? SLOP_PX.mouse : SLOP_PX.other;
  return Math.hypot(at.x - start.x, at.y - start.y) > slop;
}

/**
 * 押し始めから見て、続く click を押す操作にするかを返す。
 * @param start 押し始め。pointerdown が来ていなければ null
 * @param end click の位置
 * @example
 * ```ts
 * const start = { x: 0, y: 0, pointerType: "mouse", popoverOpen: false, blocked: false };
 * acceptsPress(start, { x: 40, y: 0 }); // false
 * ```
 */
export function acceptsPress(start: PressStart | null, end: Point): boolean {
  if (!start) return ACCEPTS_CLICK_WITHOUT_START;
  if (start.popoverOpen || start.blocked) return false;
  return !exceedsSlop(start, end);
}

/**
 * canvas の上の点が、池か砂の上なら、その地面の点を返す。
 * @param pose 今のカメラの姿勢。押しても反応しない間は null
 * @param view canvas の大きさ（CSS の px）
 * @param at canvas の左上からの位置（CSS の px）
 * @returns 地面の点。姿勢が無いときと、池でも砂でもないときは null
 * @example
 * ```ts
 * pressedPoint(null, { width: 375, height: 812 }, { x: 0, y: 0 }); // null
 * ```
 */
export function pressedPoint(
  pose: ScrollPose | null,
  view: Readonly<{ width: number; height: number }>,
  at: Point,
): Readonly<{ x: number; z: number }> | null {
  const point = pose && floorPointAt(pose, view, at);
  return point && spotAt(point.x, point.z) ? point : null;
}
