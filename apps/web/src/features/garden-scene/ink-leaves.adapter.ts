import {
  CanvasTexture,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  NormalBlending,
  type PlaneGeometry,
  ShaderMaterial,
  Sphere,
  Vector3,
} from "three";
import { present } from "../../shared/lib/present.logic";
import { rng } from "../../shared/lib/rng";
import { TAU, type Point3 } from "./ink-geometry.logic";
import { SHAPE_FILL, WASH_ATLAS_STOPS, parseHexRgb } from "./scene-colors.logic";

/** 葉・花・針・草の 4×4 アトラスのタイル番号 */
export const INK_ATLAS_TILES = {
  fan0: 0,
  fan1: 1,
  fan2: 2,
  wash: 3,
  sakura0: 4,
  sakura1: 5,
  momiji0: 6,
  momiji1: 7,
  green0: 8,
  green1: 9,
  grass: 10,
} as const;

/** 葉アトラスのタイル番号 */
export type InkAtlasTile = (typeof INK_ATLAS_TILES)[keyof typeof INK_ATLAS_TILES];

/** 葉の札 1 枚の配置と見た目の指定 */
export type LeafInstance = Readonly<{
  /** 中心座標 `[x, y, z]`（m） */
  position: Point3;
  /** 大きさ（m） */
  size: number;
  /** 回転角（ラジアン、既定は 0） */
  rotation?: number;
  /** アトラスのタイル番号 */
  tile: InkAtlasTile;
  /** 揺れの倍率（既定は 1） */
  sway?: number;
  /** 16 進の色文字列 */
  color: string;
  /** 濃さ（既定は 1） */
  alpha?: number;
  /** 向き（0: 正面、1: 縦軸ビルボード、2: 地面に寝かせる。既定は 0） */
  facing?: number;
}>;

/** 葉メッシュの配置オプション */
export type LeafMeshOptions = Readonly<{
  /** 描画順（既定は 3） */
  renderOrder?: number;
}>;

type Point2 = readonly [number, number];

const ATLAS_TILE_SIZE = 256;
const ATLAS_GRID = 4;
const ATLAS_SEED = 23;
const MOMIJI_LOBES = [0.5, 0.78, 0.94, 1.05, 0.94, 0.78, 0.5] as const;

/**
 * 筆で描いた 11 種類の葉・花・針・草を 4×4 グリッドに収めた 1024×1024 の canvas アトラステクスチャを生成する。
 * 色は持たず白と透明度で描き、描画時にインスタンス属性の色を掛ける。
 * @returns ミップマップ有効の `CanvasTexture`
 * @example
 * ```ts
 * const atlasTexture = createInkAtlasTexture();
 * ```
 */
export function createInkAtlasTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_TILE_SIZE * ATLAS_GRID;
  canvas.height = ATLAS_TILE_SIZE * ATLAS_GRID;
  const ctx = present(canvas.getContext("2d"));
  const rand = rng(ATLAS_SEED);

  const drawTaperedLine = (
    pts: readonly [Point2, Point2, Point2],
    width: number,
    alpha = 1,
  ): void => {
    const steps = 14;
    const [p, q, r] = pts;
    const sample = (t: number): Point2 => {
      const m = 1 - t;
      return [
        m * m * p[0] + 2 * m * t * q[0] + t * t * r[0],
        m * m * p[1] + 2 * m * t * q[1] + t * t * r[1],
      ];
    };
    const left: Point2[] = [];
    const right: Point2[] = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const cur = sample(t);
      const next = sample(Math.min(1, t + 0.02));
      const prev = sample(Math.max(0, t - 0.02));
      let dx = next[0] - prev[0];
      let dy = next[1] - prev[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const half =
        (width / 2) * Math.pow(Math.min(1, (t + 0.05) / 0.15) * Math.min(1, (1.04 - t) / 0.7), 0.7);
      left.push([cur[0] - dy * half, cur[1] + dx * half]);
      right.unshift([cur[0] + dy * half, cur[1] - dx * half]);
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = SHAPE_FILL;
    ctx.beginPath();
    const outline = [...left, ...right];
    for (let i = 0; i < outline.length; i++) {
      const pt = present(outline[i]);
      if (i === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const drawTile = (index: number, draw: () => void): void => {
    const col = index % ATLAS_GRID;
    const row = Math.floor(index / ATLAS_GRID);
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      col * ATLAS_TILE_SIZE + 3,
      row * ATLAS_TILE_SIZE + 3,
      ATLAS_TILE_SIZE - 6,
      ATLAS_TILE_SIZE - 6,
    );
    ctx.clip();
    ctx.translate(
      col * ATLAS_TILE_SIZE + ATLAS_TILE_SIZE / 2,
      row * ATLAS_TILE_SIZE + ATLAS_TILE_SIZE / 2,
    );
    draw();
    ctx.restore();
  };

  for (let i = 0; i < 3; i++) {
    drawTile(i, () => {
      const needleCount = 19 + i * 3;
      for (let k = 0; k < needleCount; k++) {
        const angle = -Math.PI * (0.02 + 0.96 * (k / (needleCount - 1))) + (rand() - 0.5) * 0.14;
        const length = 84 + rand() * 34;
        drawTaperedLine(
          [
            [0, 44],
            [Math.cos(angle) * length * 0.5, 44 + Math.sin(angle) * length * 0.55],
            [Math.cos(angle) * length, 46 + Math.sin(angle) * length],
          ],
          6.6,
          0.95,
        );
      }
      ctx.fillStyle = SHAPE_FILL;
      ctx.beginPath();
      ctx.ellipse(0, 42, 13, 8, 0, 0, 7);
      ctx.fill();
    });
  }

  drawTile(INK_ATLAS_TILES.wash, () => {
    for (let k = 0; k < 46; k++) {
      const angle = rand() * 7;
      const dist = Math.sqrt(rand()) * 62;
      const radius = 26 + rand() * 30;
      const x = Math.cos(angle) * dist;
      const y = Math.sin(angle) * dist * 0.8;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      for (const [stop, color] of WASH_ATLAS_STOPS) grad.addColorStop(stop, color);
      ctx.fillStyle = grad;
      ctx.fillRect(-128, -128, ATLAS_TILE_SIZE, ATLAS_TILE_SIZE);
    }
  });

  const drawSakuraBlossom = (x: number, y: number, r: number, angle: number): void => {
    for (let k = 0; k < 5; k++) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + (k * TAU) / 5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * 0.62, -r * 0.5, -r * 0.42, -r * 1.05, -r * 0.08, -r * 0.94);
      ctx.lineTo(0, -r * 0.8);
      ctx.lineTo(r * 0.08, -r * 0.94);
      ctx.bezierCurveTo(r * 0.42, -r * 1.05, r * 0.62, -r * 0.5, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  };

  const drawMomijiLeaf = (x: number, y: number, r: number, angle: number): void => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    for (let k = 0; k < MOMIJI_LOBES.length; k++) {
      const lobeAngle = -Math.PI / 2 + (k - 3) * 0.72;
      const lobeLength = r * present(MOMIJI_LOBES[k]);
      ctx.lineTo(Math.cos(lobeAngle - 0.36) * r * 0.26, Math.sin(lobeAngle - 0.36) * r * 0.26);
      ctx.quadraticCurveTo(
        Math.cos(lobeAngle - 0.17) * lobeLength * 0.62,
        Math.sin(lobeAngle - 0.17) * lobeLength * 0.62,
        Math.cos(lobeAngle) * lobeLength,
        Math.sin(lobeAngle) * lobeLength,
      );
      ctx.quadraticCurveTo(
        Math.cos(lobeAngle + 0.17) * lobeLength * 0.62,
        Math.sin(lobeAngle + 0.17) * lobeLength * 0.62,
        Math.cos(lobeAngle + 0.36) * r * 0.26,
        Math.sin(lobeAngle + 0.36) * r * 0.26,
      );
    }
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = SHAPE_FILL;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.1);
    ctx.lineTo(r * 0.05, r * 0.7);
    ctx.stroke();
    ctx.restore();
  };

  const scatter = (
    count: number,
    drawItem: (x: number, y: number, angle: number) => void,
  ): void => {
    ctx.fillStyle = SHAPE_FILL;
    for (let k = 0; k < count; k++) {
      const angle = rand() * 7;
      const dist = Math.sqrt(rand()) * 98;
      ctx.save();
      ctx.globalAlpha = 0.55 + rand() * 0.45;
      drawItem(Math.cos(angle) * dist, Math.sin(angle) * dist * 0.86, rand() * 7);
      ctx.restore();
    }
  };

  for (const tileIndex of [INK_ATLAS_TILES.sakura0, INK_ATLAS_TILES.sakura1] as const) {
    drawTile(tileIndex, () => {
      scatter(11, (x, y, a) => drawSakuraBlossom(x * 0.9, y * 0.9, 21 + rand() * 12, a));
      scatter(16, (x, y) => {
        ctx.beginPath();
        ctx.arc(x, y, 3 + rand() * 5, 0, 7);
        ctx.fill();
      });
    });
  }

  for (const tileIndex of [INK_ATLAS_TILES.momiji0, INK_ATLAS_TILES.momiji1] as const) {
    drawTile(tileIndex, () => {
      scatter(13, (x, y, a) =>
        drawMomijiLeaf(x * 0.86, y * 0.86, 21 + rand() * 15, (a - 3.5) * 0.5),
      );
    });
  }

  for (const tileIndex of [INK_ATLAS_TILES.green0, INK_ATLAS_TILES.green1] as const) {
    drawTile(tileIndex, () => {
      scatter(34, (x, y, a) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((a - 3.5) * 0.35);
        ctx.beginPath();
        const len = 13 + rand() * 10;
        ctx.moveTo(-len, 0);
        ctx.quadraticCurveTo(0, -len * 0.72, len, 0);
        ctx.quadraticCurveTo(0, len * 0.6, -len, 0);
        ctx.fill();
        ctx.restore();
      });
    });
  }

  drawTile(INK_ATLAS_TILES.grass, () => {
    for (let k = 0; k < 17; k++) {
      const x = (k - 8) * 6 + rand() * 6;
      const height = 70 + rand() * 95;
      const bend = (k - 8) * 8 + (rand() - 0.5) * 30;
      drawTaperedLine(
        [
          [x, 118],
          [x + bend * 0.2, 118 - height * 0.7],
          [x + bend, 118 - height],
        ],
        7,
        0.9,
      );
    }
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.anisotropy = 4;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

const LEAF_VERTEX_SHADER = `
attribute vec3 iP; attribute vec4 iS; attribute vec4 iC; attribute float iF; uniform float uTime;
varying vec2 vUv, vQ; varying vec4 vC; varying float vD, vY;
void main() {
  vec3 p = iP; float rot = iS.y;
  vec4 w = modelMatrix * vec4(p, 1.0);
  w.x += sin(uTime * 0.8 + w.x * 0.7 + w.z) * 0.018 * iS.w;
  float c = cos(rot), s = sin(rot); vec2 q = mat2(c, s, -s, c) * position.xy * iS.x;
  vec4 m;
  if (iF > 1.5) { w.xz += q; m = viewMatrix * w; }
  else if (iF > 0.5) { vec3 r = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0])); w.xyz += r * q.x + vec3(0.0, q.y, 0.0); m = viewMatrix * w; }
  else { m = viewMatrix * w; m.xy += q; }
  float ti = iS.z; vUv = (vec2(mod(ti, 4.0), 3.0 - floor(ti / 4.0)) + position.xy + 0.5) / 4.0;
  vQ = w.xy * 0.9 + w.z * 0.4 + position.xy * 0.4;
  vC = iC; vD = length(m.xyz); vY = w.y; gl_Position = projectionMatrix * m;
}`;

function leafFragmentShader(commonGlsl: string): string {
  return (
    commonGlsl +
    `uniform sampler2D uAtlas; varying vec2 vUv, vQ; varying vec4 vC; varying float vD, vY;
void main() {
  float a = texture2D(uAtlas, vUv).a; float n = texture2D(uN, vQ * 0.35).r;
  a *= vC.a * (0.72 + 0.56 * n) * smoothstep(0.7, 2.0, vD);
  a *= smoothstep(0.1, 0.75, uTint + (n - 0.5) * 0.5);
  float f = aerial(vD, vY);
  gl_FragColor = vec4(mix(vC.rgb * (1.0 + (n - 0.5) * 0.3), uMist, f), min(a, 1.0) * (1.0 - f * 0.45));
}`
  );
}

/**
 * 葉・花・針・草用の `ShaderMaterial` を作成する。
 * @param sharedUniforms 共通 uniform の辞書
 * @param commonGlsl 共通 GLSL ヘッダー
 * @returns 葉描画用の `ShaderMaterial`
 * @example
 * ```ts
 * const mat = createLeafMaterial(uniforms, commonGlsl);
 * ```
 */
export function createLeafMaterial(
  sharedUniforms: Readonly<Record<string, { value: unknown }>>,
  commonGlsl: string,
): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: LEAF_VERTEX_SHADER,
    fragmentShader: leafFragmentShader(commonGlsl),
    blending: NormalBlending,
    uniforms: {
      ...sharedUniforms,
    },
  });
}

/**
 * 葉・花・針・草のインスタンス配列を 1 つの `InstancedBufferGeometry` メッシュにまとめる。
 * @param items インスタンス配置の一覧
 * @param quadGeometry 共有する 1×1 の板ジオメトリ
 * @param material 共有マテリアル
 * @param options 描画順の指定
 * @returns 葉の束の `Mesh`
 * @example
 * ```ts
 * const mesh = createLeafMesh(items, quad, sharedMat, { renderOrder: 3 });
 * ```
 */
export function createLeafMesh(
  items: readonly LeafInstance[],
  quadGeometry: PlaneGeometry,
  material: ShaderMaterial,
  options: LeafMeshOptions = {},
): Mesh {
  const renderOrder = options.renderOrder ?? 3;

  const geometry = new InstancedBufferGeometry();
  geometry.index = quadGeometry.index;
  geometry.setAttribute("position", quadGeometry.getAttribute("position"));

  const positions: number[] = [];
  const scales: number[] = [];
  const colors: number[] = [];
  const flags: number[] = [];
  let maxRadius = 1;

  for (const item of items) {
    const [x, y, z] = item.position;
    positions.push(x, y, z);
    scales.push(item.size, item.rotation ?? 0, item.tile, item.sway ?? 1);
    const [r, g, b] = parseHexRgb(item.color);
    colors.push(r, g, b, item.alpha ?? 1);
    flags.push(item.facing ?? 0);
    maxRadius = Math.max(maxRadius, Math.hypot(x, y, z) + item.size);
  }

  geometry.setAttribute("iP", new InstancedBufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("iS", new InstancedBufferAttribute(new Float32Array(scales), 4));
  geometry.setAttribute("iC", new InstancedBufferAttribute(new Float32Array(colors), 4));
  geometry.setAttribute("iF", new InstancedBufferAttribute(new Float32Array(flags), 1));
  geometry.instanceCount = items.length;
  geometry.boundingSphere = new Sphere(new Vector3(), maxRadius);

  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = renderOrder;
  return mesh;
}
