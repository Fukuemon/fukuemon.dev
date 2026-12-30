import { INTRO } from "../../domain/intro-timing";
import { DESIGN } from "../../domain/layout";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** 0〜1 の進み具合を、始めと終わりをゆっくりにした値にする（3 次の ease-in-out） */
export function easeInOut(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** canvas の画素の倍率。端末の倍率を、縦長の画面は 1.25、横長の画面は 1.5 までにする */
export function pixelRatio(devicePixelRatio: number, portrait: boolean): number {
  return Math.min(devicePixelRatio || 1, portrait ? 1.25 : 1.5);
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
