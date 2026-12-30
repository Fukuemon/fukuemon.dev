/**
 * 取っ手と下のバーの指の動きを 1 回ずつ読む。向きの判定は sheet-gesture.logic.ts が持ち、面と画面の切り替えは呼ぶ側が持つ。
 */
import { type Axis, dragAxis, startsAtEdge } from "./sheet-gesture.logic";

/** 離した速さを測る時間の幅 */
const VELOCITY_WINDOW_MS = 90;
const MS_PER_SECOND = 1000;

/** 離したときの指の動きと速さ。速さは px/秒で、右と下を正にする */
export type Release = { dx: number; dy: number; velocityX: number; velocityY: number };

/** 指の動きを受ける側の操作 */
export type GestureHandlers = {
  /** 指が触れた時点で指の動きを捕まえる。要素の外へ出る動きを取りこぼさないためで、中に押せる要素があるときは使わない */
  holds?: boolean;
  /** 指が触れたとき */
  press?: () => void;
  /** 向きが決まったとき。false を返すと、この指の動きは受けない */
  accept: (axis: Axis) => boolean;
  move?: (axis: Axis, dx: number, dy: number) => void;
  release: (axis: Axis, release: Release, cancelled: boolean) => void;
  /** 向きを受けずに終わったとき。押しただけのときも含む */
  drop?: () => void;
};

type Point = { x: number; y: number; time: number };

type Track = { pointer: number; points: [Point, ...Point[]]; axis: Axis | undefined };

const pointOf = (event: PointerEvent): Point => ({
  x: event.clientX,
  y: event.clientY,
  time: event.timeStamp,
});

function releaseOf(track: Track, event: PointerEvent): Release {
  const [start] = track.points;
  const from = track.points.find((point) => event.timeStamp - point.time < VELOCITY_WINDOW_MS);
  const elapsed = from ? event.timeStamp - from.time : 0;
  const speed = (now: number, then: number) =>
    elapsed > 0 ? ((now - then) / elapsed) * MS_PER_SECOND : 0;
  return {
    dx: event.clientX - start.x,
    dy: event.clientY - start.y,
    velocityX: from ? speed(event.clientX, from.x) : 0,
    velocityY: from ? speed(event.clientY, from.y) : 0,
  };
}

/**
 * 要素の上で始まる指の動きを受ける。2 本目の指は受けず、8px 以上動かした後の click は、受けない動きでも止める。
 *
 * @param element - 指が触れ始める要素
 * @param handlers - 動きを受ける側の操作
 * @returns 途中の動きを捨てる関数
 * @example
 * const abort = watchGesture(bar, { accept: () => true, release: () => {} });
 */
export function watchGesture(element: HTMLElement, handlers: GestureHandlers): () => void {
  let track: Track | undefined;
  let dragged = false;
  const drop = () => {
    if (!track) return;
    track = undefined;
    handlers.drop?.();
  };
  const decide = (current: Track, event: PointerEvent): boolean => {
    const [start] = current.points;
    const dx = event.clientX - start.x;
    const axis = dragAxis(dx, event.clientY - start.y);
    if (!axis) return false;
    // constraint: 受けない動きでも、指を動かした後の click はボタンを押す意図ではないので止める
    dragged = true;
    if ((axis === "x" && startsAtEdge(start.x, innerWidth)) || !handlers.accept(axis)) {
      drop();
      return false;
    }
    current.axis = axis;
    element.setPointerCapture(current.pointer);
    return true;
  };
  element.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    dragged = false;
    track = { pointer: event.pointerId, points: [pointOf(event)], axis: undefined };
    if (handlers.holds) element.setPointerCapture(event.pointerId);
    handlers.press?.();
  });
  const follow = (event: PointerEvent) => {
    const current = track;
    if (!current || event.pointerId !== current.pointer) return;
    if (!current.axis && !decide(current, event)) return;
    const [start] = current.points;
    current.points.push(pointOf(event));
    if (current.axis) {
      handlers.move?.(current.axis, event.clientX - start.x, event.clientY - start.y);
    }
  };
  const end = (event: PointerEvent) => {
    const current = track;
    if (!current || event.pointerId !== current.pointer) return;
    if (!current.axis) return drop();
    track = undefined;
    handlers.release(current.axis, releaseOf(current, event), event.type === "pointercancel");
  };
  // constraint: 捕まえていない指は要素の外で動き、離れることがあるので、window で受ける
  addEventListener("pointermove", follow);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
  // constraint: キーボードと読み上げの click は detail が 0 なので、指を動かした後でも止めない
  element.addEventListener(
    "click",
    (event) => {
      if (!dragged || event.detail === 0) return;
      dragged = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  return drop;
}
