import { CatmullRomCurve3, LineCurve3, Vector3 } from "three";
import { present } from "../../../shared/lib/present.logic";
import { rng } from "../../../shared/lib/rng";
import { TAU, type Point3 } from "./ink-geometry.logic";
import { parseHexRgb } from "./scene-colors.logic";

/** 筆の線 1 本の描き方の指定 */
type StrokeOptions = Readonly<{
  /** 線の太さ（m、既定は 0.05） */
  width?: number;
  /** 墨の濃さ（0〜1、既定は 0.85） */
  alpha?: number;
  /** かすれの強さ（0〜1、既定は 0.5） */
  dry?: number;
  /** 入りの長さの割合（既定は 0.08） */
  taperIn?: number;
  /** 抜きの長さの割合（既定は 0.25） */
  taperOut?: number;
  /** true のとき地面に寝かせた帯として描く（既定は false） */
  flat?: boolean;
  /** 線の色の 16 進文字列。省略または null で墨色（`#000000` も墨色になる） */
  color?: string | null;
  /** 曲線の分割数。省略または 0 で長さから自動計算 */
  segments?: number;
  /** 手の揺れの振幅（m、既定は 0） */
  wobble?: number;
  /** 曲線を閉じるか（既定は false） */
  closed?: boolean;
}>;

/** 楕円の輪を描くときの指定 */
type StrokeRingOptions = StrokeOptions &
  Readonly<{
    /** 輪を刻む制御点の数（既定は 14） */
    ringPoints?: number;
    /** 開始角（ラジアン）。省略時は乱数 */
    startAngle?: number;
    /** 描く角度の幅（ラジアン、既定は 2π × 0.97） */
    sweepAngle?: number;
    /** 半径のゆらぎ（既定は 0.03） */
    jitter?: number;
  }>;

/** 筆の線のメッシュへ渡す頂点属性の純粋データ */
export type StrokeBufferData = Readonly<{
  positions: Float32Array;
  directions: Float32Array;
  sizes: Float32Array;
  brushes: Float32Array;
  colors: Float32Array;
  indices: readonly number[];
}>;

/** 1 つの物の筆の線を束ねるビルダー */
export type StrokeBuilder = Readonly<{
  add: (points: readonly Point3[], options?: StrokeOptions) => StrokeBuilder;
  ring: (
    centerX: number,
    y: number,
    centerZ: number,
    radiusX: number,
    radiusZ: number,
    options?: StrokeRingOptions,
  ) => StrokeBuilder;
  build: () => StrokeBufferData;
}>;

/**
 * 複数の 3 次元筆線を 1 つのジオメトリ属性配列へまとめるビルダーを作る。
 * 同じシードで同じ順に呼ぶと常に同じ頂点データを返す。
 * @param seed 乱数シード（既定は 1）
 * @returns 線と輪を追加してバッファデータを取り出すビルダー
 * @example
 * ```ts
 * const data = createStrokeBuilder(3).add([[0, 0, 0], [1, 1, 0]]).build();
 * ```
 */
export function createStrokeBuilder(seed = 1): StrokeBuilder {
  const rand = rng(seed);
  const positions: number[] = [];
  const directions: number[] = [];
  const sizes: number[] = [];
  const brushes: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const builder: StrokeBuilder = {
    add(points, options = {}) {
      if (points.length < 2) return builder;
      const width = options.width ?? 0.05;
      const alpha = options.alpha ?? 0.85;
      const dry = options.dry ?? 0.5;
      const taperIn = options.taperIn ?? 0.08;
      const taperOut = options.taperOut ?? 0.25;
      const flat = options.flat ?? false;
      const flatFlag = flat ? 1 : 0;
      const color = options.color ?? null;
      const segments = options.segments ?? 0;
      const wobble = options.wobble ?? 0;
      const closed = options.closed ?? false;

      const vectors = points.map(([x, y, z]) => new Vector3(x, y, z));
      const curve =
        vectors.length > 2
          ? new CatmullRomCurve3(vectors, closed)
          : new LineCurve3(present(vectors[0]), present(vectors[1]));
      const length = curve.getLength();
      const count = segments || Math.max(5, Math.min(60, Math.ceil(length / 0.16)));
      const strokeSeed = rand();
      const phase = rand() * 6;
      const baseVertex = positions.length / 3;
      const [cr, cg, cb] = color ? parseHexRgb(color) : ([0, 0, 0] as const);

      for (let k = 0; k <= count; k++) {
        const t = k / count;
        const point = curve.getPoint(t);
        const tangent = curve.getTangent(t);
        if (wobble !== 0) {
          point.x += Math.sin(t * 9 + phase) * wobble;
          point.y += (flat ? 0 : Math.sin(t * 7 + phase * 2)) * wobble;
          point.z += flat ? Math.sin(t * 8 + phase) * wobble : 0;
        }
        const taper = Math.pow(
          Math.min(1, (t + 0.012) / taperIn) * Math.min(1, (1.012 - t) / taperOut),
          0.6,
        );
        const halfWidth =
          (width / 2) *
          taper *
          (0.86 + 0.26 * Math.sin(t * 5.3 + phase) * Math.sin(t * 13 + phase * 3));
        const clampedHalfWidth = Math.max(1e-4, halfWidth);
        const uCoord = (t * length) / Math.max(0.25, width * 6);

        for (const side of [-1, 1] as const) {
          positions.push(point.x, point.y, point.z);
          directions.push(tangent.x, tangent.y, tangent.z);
          sizes.push(side, clampedHalfWidth, uCoord, t);
          brushes.push(alpha, dry, flatFlag, strokeSeed);
          colors.push(cr, cg, cb);
        }

        if (k < count) {
          const j = baseVertex + k * 2;
          indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
        }
      }
      return builder;
    },

    ring(centerX, y, centerZ, radiusX, radiusZ, options = {}) {
      const ringPoints = options.ringPoints ?? 14;
      const startAngle = options.startAngle ?? rand() * TAU;
      const sweepAngle = options.sweepAngle ?? TAU * 0.97;
      const jitter = options.jitter ?? 0.03;
      const points: Point3[] = [];
      for (let k = 0; k <= ringPoints; k++) {
        const angle = startAngle + (sweepAngle * k) / ringPoints;
        const scale = 1 + (rand() - 0.5) * jitter;
        points.push([
          centerX + Math.cos(angle) * radiusX * scale,
          y,
          centerZ + Math.sin(angle) * radiusZ * scale,
        ]);
      }
      return builder.add(points, { flat: true, ...options });
    },

    build() {
      return {
        positions: new Float32Array(positions),
        directions: new Float32Array(directions),
        sizes: new Float32Array(sizes),
        brushes: new Float32Array(brushes),
        colors: new Float32Array(colors),
        indices: [...indices],
      };
    },
  };

  return builder;
}
