import type { Vec2 } from "../../domain/layout";
import { sample } from "./curve.logic";

/** 絵の層。遠景、中景、近景。 */
export type Layer = "far" | "mid" | "near";

/** 線 1 本の筆の運び方。 */
export type StrokeOptions = {
  /** 筆の太さ（px） */
  readonly w: number;
  /** 墨の濃さ（0〜1） */
  readonly a: number;
  /** かすれ（0〜1） */
  readonly dry?: number;
  /** 描き始める時刻（ms） */
  readonly t0: number;
  /** 描く時間（ms） */
  readonly dur: number;
  /** 入りの長さ（線の長さに対する割合） */
  readonly tin?: number;
  /** 抜きの長さ（線の長さに対する割合） */
  readonly tout?: number;
  /** 線の太さに足す幅（px） */
  readonly lw?: number;
};

/** 筆の線 1 本。p は 3 px ごとに取った中心線の点の列である。 */
export type Stroke = Required<StrokeOptions> & {
  readonly layer: Layer;
  readonly p: readonly Vec2[];
};

/** 松の葉の下に敷く、淡い円 */
export type Tint = {
  readonly layer: Layer;
  readonly x: number;
  readonly y: number;
  readonly r: number;
};

/** 中心線の点を取る間隔（px） */
const STEP = 3;

/**
 * 筆の毛の数。試作の Canvas 版は毛ごとに乱数を 4 つ使う。
 * SVG では毛を描かないが、後の線を同じにするため、筆はこの数の 4 倍だけ乱数を進める。
 */
export function hairCount(w: number): number {
  return Math.max(1, Math.round(w / 1.5));
}

/** 制御点の列を、STEP ごとに取った中心線にし、省いた値に既定の値を入れた線にする */
export function toStroke(layer: Layer, pts: readonly Vec2[], o: StrokeOptions): Stroke {
  return {
    layer,
    p: sample(pts, STEP),
    w: o.w,
    a: o.a,
    dry: o.dry ?? 0.4,
    t0: o.t0,
    dur: o.dur,
    tin: o.tin ?? 0.12,
    tout: o.tout ?? 0.3,
    lw: o.lw ?? 1.7,
  };
}
