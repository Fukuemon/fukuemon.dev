// カメラの位置、画角、補間の割合を、画面の大きさと時刻から決める。three と DOM に触れない。
import { INTRO } from "../../domain/intro-timing";
import { DESIGN } from "../../domain/layout";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** 0〜1 の進み具合を、始めと終わりをゆっくりにした値にする（3 次の ease-in-out） */
export function easeInOut(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** 和紙の間を移る間の、カメラの縦の画角（度）。縦長の画面は広くする */
export function stationFov(portrait: boolean): number {
  return portrait ? 62 : 46;
}

/** canvas の画素の倍率。端末の倍率を、縦長の画面は 1.25、横長の画面は 1.5 までにする */
export function pixelRatio(devicePixelRatio: number, portrait: boolean): number {
  return Math.min(devicePixelRatio || 1, portrait ? 1.25 : 1.5);
}

/**
 * 和紙を画面に収めて正面から見る、和紙からカメラまでの距離（m）。
 * @param paper 和紙の幅と高さ（m）
 * @param aspect 画面の幅と高さの比
 * @param fov カメラの縦の画角（度）
 */
export function stationDistance(
  paper: { readonly w: number; readonly h: number },
  aspect: number,
  fov: number,
  portrait: boolean,
): number {
  const t2 = 2 * Math.tan((fov * Math.PI) / 360);
  return Math.max(2.1, paper.w / (portrait ? 0.88 : 0.46) / (t2 * aspect), paper.h / 0.65 / t2);
}

/** 墨の絵の SVG と同じ切り取り方になる、最初のカメラの縦の画角（度）。w と h は画面の大きさ（px） */
export function introFov(w: number, h: number): number {
  const tanDesign = Math.tan((DESIGN.fov * Math.PI) / 360);
  const a = w / h;
  const svgW = a >= 16 / 9 ? w : a > 1 ? (h * 16) / 9 : w * 1.25;
  return (Math.atan((tanDesign * h) / ((svgW * 9) / 16)) * 360) / Math.PI;
}

/**
 * 色を差し始めてから t（ms）の、カメラの移動と淡彩の進み具合（0〜1）。
 * 移動は INTRO.move0 から INTRO.move の長さで、淡彩は INTRO.tint0 から INTRO.tint の長さで進める。
 */
export function enterProgress(t: number): { readonly move: number; readonly tint: number } {
  return {
    move: easeInOut(clamp01((t - INTRO.move0) / INTRO.move)),
    tint: clamp01((t - INTRO.tint0) / INTRO.tint),
  };
}

/** 色を差し始めてから t（ms）の後も、カメラが動いているか */
export function entering(t: number): boolean {
  return t < INTRO.move0 + INTRO.move;
}

/** 範囲の外の和紙の番号を、端から反対の端へ回した番号にする */
export function wrapStation(i: number, n: number): number {
  return ((i % n) + n) % n;
}

/** 前のフレームからの時間（ms）。前のフレームが無いときは 16、間が空いたときは 100 までにする */
export function frameDelta(now: number, last: number): number {
  return last ? Math.min(100, now - last) : 16;
}

/** 1 フレームで、カメラを目標へ寄せる割合。止めている間は、すぐ目標に移す */
export function followRate(dt: number, paused: boolean): number {
  return paused ? 1 : 1 - Math.exp(-dt / 260);
}

/** 舞う物だけが動く間の、フレームの最小の間隔（ms）。60 fps のフレームの間隔より少し短くし、60Hz の画面でフレームを飛ばさない */
const MIN_FRAME_MS = 15;

/** 舞う物だけが動く間は、60 fps を上限にする。リフレッシュレートの高い画面で、見た目を変えずに描く回数を減らすためである */
export function skipsFrame(onlyFall: boolean, now: number, last: number): boolean {
  return onlyFall && now - last < MIN_FRAME_MS;
}
