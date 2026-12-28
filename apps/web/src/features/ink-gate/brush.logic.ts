import { ridgeY, type Peak, type Vec2 } from "../../domain/layout";
import { rng } from "../../shared/lib/rng";
import { sample } from "./curve.logic";
import {
  hairCount,
  toStroke,
  type Layer,
  type Stroke,
  type StrokeOptions,
  type Tint,
} from "./stroke.logic";
import { present } from "../../shared/lib/present.logic";

/** 松の葉の線の置き方。既定は、近景の層に置き、下に淡い円を敷き、葉の線を切らない */
type NeedleOptions = {
  readonly layer?: Layer;
  readonly tint?: boolean;
  /** 葉の線 1 本を、描く区間の列に分ける */
  readonly clip?: (pts: readonly Vec2[]) => readonly (readonly Vec2[])[];
};

/** 墨の絵の線と淡い円を溜める筆。描くメソッドは `strokes` と `tints` に足し、`t0` は描き始める時刻（ms）である。 */
export type Brush = {
  readonly strokes: readonly Stroke[];
  readonly tints: readonly Tint[];
  add(layer: Layer, pts: readonly Vec2[], o: StrokeOptions): void;
  mountain(
    peaks: readonly Peak[],
    base: number,
    x0: number,
    x1: number,
    n: number,
    alpha: number,
    t0: number,
  ): void;
  stone(cx: number, by: number, w: number, h: number, t0: number): void;
  needles(cx: number, cy: number, r: number, t0: number, o?: NeedleOptions): void;
  branch(pts: readonly Vec2[], w: number, t0: number, dur: number, n: number, r: number): void;
};

/**
 * 筆の線を溜める筆を作る。同じ種で同じ順に呼べば、同じ線ができる。
 * 乱数を進める順を変えると、絵が変わる。
 */
export function brush(seed: number): Brush {
  const R = rng(seed);
  const strokes: Stroke[] = [];
  const tints: Tint[] = [];

  function add(layer: Layer, pts: readonly Vec2[], o: StrokeOptions): void {
    const stroke = toStroke(layer, pts, o);
    for (let b = hairCount(o.w); b > 0; b--) {
      R();
      R();
      R();
      R();
    }
    strokes.push(stroke);
  }

  function mountain(
    peaks: readonly Peak[],
    base: number,
    x0: number,
    x1: number,
    n: number,
    alpha: number,
    t0: number,
  ): void {
    const y = (x: number) => ridgeY({ peaks, base }, x);
    for (let k = -1; k < n; k++) {
      const pts: Vec2[] = [];
      for (let x = x0; x <= x1; x += 45) {
        const yy = y(x) + Math.max(0, k) * 15;
        if (yy < base - 6) pts.push([x, yy + (k < 0 ? 0 : (R() - 0.5) * 5)]);
      }
      if (pts.length < 3) continue;
      if (k < 0)
        add("far", pts, { w: 4, a: alpha * 2.4, dry: 0.55, t0, dur: 750, tin: 0.25, tout: 0.3 });
      else
        add("far", pts, {
          w: 30,
          a: alpha * Math.pow(1 - k / n, 1.4),
          dry: 0.12,
          lw: 5,
          t0: t0 + 120 + k * 45,
          dur: 650,
          tin: 0.3,
          tout: 0.3,
        });
    }
  }

  function stone(cx: number, by: number, w: number, h: number, t0: number): void {
    const hw = (v: number) => (w / 2) * Math.pow(v, 0.6) * (1 + 0.06 * Math.sin(v * 9 + cx));
    const mid = (v: number) => cx - w * 0.1 * (1 - v);
    const rows = Math.round(h / 8);
    for (let k = 1; k <= rows; k++) {
      const v = k / rows,
        yy = by - h * (1 - v),
        m = mid(v),
        e = hw(v),
        ridge = m - e * 0.15;
      add(
        "mid",
        [
          [m - e, yy],
          [(m - e + ridge) / 2, yy - 2],
          [ridge, yy],
        ],
        {
          w: 9,
          a: 0.16 + 0.12 * v,
          dry: 0.5,
          lw: 2.6,
          t0: t0 + 150 + k * 22,
          dur: 200,
          tin: 0.1,
          tout: 0.2,
        },
      );
      add(
        "mid",
        [
          [ridge, yy],
          [(m + e + ridge) / 2, yy - 2],
          [m + e, yy],
        ],
        {
          w: 9,
          a: 0.5 + 0.3 * v,
          dry: 0.4,
          lw: 2.6,
          t0: t0 + 180 + k * 22,
          dur: 220,
          tin: 0.05,
          tout: 0.2,
        },
      );
    }
    const o: Vec2[] = [];
    for (let q = 0; q <= 16; q++) {
      const vv = Math.abs(1 - q / 8),
        sg = q < 8 ? -1 : 1;
      o.push([mid(vv) + sg * hw(vv), by - h * (1 - vv)]);
    }
    add("mid", o, { w: w * 0.03 + 4, a: 0.85, dry: 0.45, t0, dur: 420 });
    add(
      "mid",
      [
        [cx - w * 0.62, by + 5],
        [cx, by + 9],
        [cx + w * 0.72, by + 4],
      ],
      { w: 7, a: 0.4, dry: 0.75, t0: t0 + 600, dur: 300 },
    );
    for (let r = 0; r < 3; r++) {
      const arc: Vec2[] = [];
      for (let q = 0; q <= 12; q++) {
        const an = Math.PI * (q / 12);
        arc.push([cx + Math.cos(an) * (w * 0.78 + r * 30), by + 12 + Math.sin(an) * (26 + r * 13)]);
      }
      add("mid", arc, {
        w: 2.4,
        a: 0.3,
        dry: 0.85,
        t0: 1650 + r * 110,
        dur: 420,
      });
    }
  }

  function needles(
    cx: number,
    cy: number,
    r: number,
    t0: number,
    { layer = "near", tint = true, clip = (pts) => [pts] }: NeedleOptions = {},
  ): void {
    for (let k = 0; k < 17; k++) {
      const an = -Math.PI * (0.06 + 0.88 * (k / 16)) + (R() - 0.5) * 0.12,
        len = r * (0.75 + R() * 0.35);
      const needle: Vec2[] = [
        [cx, cy],
        [cx + Math.cos(an) * len * 0.5, cy + Math.sin(an) * len * 0.52],
        [cx + Math.cos(an) * len, cy + Math.sin(an) * len],
      ];
      for (const run of clip(needle))
        add(layer, run, {
          w: 2.3,
          a: 0.8,
          dry: 0.3,
          t0: t0 + k * 11,
          dur: 110,
          tin: 0.05,
          tout: 0.5,
        });
    }
    if (tint) tints.push({ layer, x: cx, y: cy - r * 0.4, r: r * 1.15 });
  }

  function branch(
    pts: readonly Vec2[],
    w: number,
    t0: number,
    dur: number,
    n: number,
    r: number,
  ): void {
    add("near", pts, { w, a: 0.85, dry: 0.5, t0, dur, tout: 0.45 });
    const p = sample(pts, 3);
    for (let k = 0; k < n; k++) {
      const q = present(p[Math.floor(p.length * (0.22 + 0.78 * ((k + 0.5) / n)))]);
      needles(
        q[0] + (R() - 0.5) * 24,
        q[1] - 6 - R() * 10,
        r * (0.85 + R() * 0.3),
        t0 + dur * 0.5 + k * 95,
      );
    }
  }

  return { strokes, tints, add, mountain, stone, needles, branch };
}
