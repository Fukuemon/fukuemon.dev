import {
  BackSide,
  BufferGeometry,
  type CanvasTexture,
  Color as ThreeColor,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
  type Side,
  Vector2,
  Vector3,
} from "three";
import type { Steps } from "./steps.logic";
import { type Point3 } from "./ink-geometry.logic";
import {
  createInkAtlasTexture,
  createLeafMaterial,
  createLeafMesh,
  type LeafInstance,
  type LeafMeshOptions,
} from "./ink-leaves.adapter";
import { INK_NOISE_SIZE, generateInkNoisePixels } from "./ink-noise.logic";
import { type StrokeBufferData } from "./ink-strokes.logic";
import { INK_DEFAULT_COLORS, parseHexRgb } from "./scene-colors.logic";

/** 全シェーダが共有する墨の uniform の集合 */
type InkSharedUniforms = Readonly<{
  uN: { value: DataTexture };
  uAtlas: { value: CanvasTexture };
  uPaper: { value: ThreeColor };
  uInk: { value: ThreeColor };
  uMist: { value: ThreeColor };
  uWhite: { value: ThreeColor };
  uGlow: { value: ThreeColor };
  uGlowA: { value: number };
  uDark: { value: number };
  uSun: { value: Vector3 };
  uFog: { value: number };
  uTint: { value: number };
  uSnow: { value: number };
  uTime: { value: number };
  uPx: { value: number };
}>;

/** 雑音テクスチャ緑成分の紙の目を使う紙マテリアルの指定 */
type PaperMaterialOptions = Readonly<{
  /** 墨の淡い濃さの基準（既定は 0.05） */
  tone?: number;
  /** 紙の目の強さ（既定は 0.65） */
  fiber?: number;
  /** 雪の積もりやすさ（既定は 0.45） */
  snow?: number;
  /** 描画する面（既定は FrontSide） */
  side?: Side;
}>;

/** 墨の面マテリアルの指定 */
type SolidMaterialOptions = Readonly<{
  /** 墨の濃さの基準（既定は 0.5） */
  tone?: number;
  /** 木目・刷毛目の強さ（既定は 0） */
  grain?: number;
  /** 皴（石の陰の斜め筆）の強さ（既定は 0） */
  cun?: number;
  /** 雪の積もりやすさ（既定は 1） */
  snow?: number;
  /** 足元の濃さ（既定は 0） */
  foot?: number;
  /** 塀の腰の帯の強さ（既定は 0） */
  band?: number;
  /** 淡彩の色（16 進文字列） */
  color?: string;
  /** 淡彩の混色率（既定は 0） */
  colorAlpha?: number;
  /** true のとき横方向の木目を使う */
  across?: boolean;
  /** true のとき UV 座標で木目を引く */
  useUv?: boolean;
  /** true のとき、墨のにじみの形を使わず、色を差す進み（uTint）に比例して面の全体を同時に染める */
  evenTint?: boolean;
  /** 描画する面（既定は FrontSide） */
  side?: Side;
}>;

/** 裏面膨張による輪郭マテリアルの指定 */
type HullOptions = Readonly<{
  /** 輪郭の太さ（m、既定は 0.03） */
  width?: number;
  /** 濃さ（既定は 0.9） */
  alpha?: number;
  /** かすれの強さ（既定は 0.5） */
  dry?: number;
}>;

/** 墨の紙・面・輪郭・筆線・葉を組み立てるツールキット */
export type InkToolkit = Readonly<{
  uniforms: InkSharedUniforms;
  createPaperMaterial: (options?: PaperMaterialOptions) => ShaderMaterial;
  createSolidMaterial: (options?: SolidMaterialOptions) => ShaderMaterial;
  createInkedMesh: (
    geometry: BufferGeometry,
    material: ShaderMaterial,
    hull?: HullOptions,
  ) => Group;
  createStrokeMesh: (data: StrokeBufferData, at?: Point3, renderOrder?: number) => Mesh;
  createLeafMesh: (items: readonly LeafInstance[], options?: LeafMeshOptions) => Mesh;
  dispose: () => void;
}>;

/** 全墨シェーダが共有する GLSL ヘッダー（`aerial` と `bleed`） */
export const INK_COMMON_GLSL = `
precision highp float;
uniform sampler2D uN; uniform vec3 uPaper, uInk, uMist, uWhite, uGlow, uSun;
uniform float uFog, uTint, uSnow, uTime, uGlowA, uDark;
float aerial(float d, float y) {
  float f = 1.0 - exp(-pow(d / uFog, 1.45));
  float low = (1.0 - smoothstep(0.0, 2.4, y)) * smoothstep(9.0, 30.0, d) * 0.5;
  return clamp(f + low * (1.0 - f), 0.0, 0.965);
}
float bleed(vec2 p, float k) { float o = texture2D(uN, p).r; return smoothstep(o - 0.02, o + 0.16, uTint * 1.2) * k; }
`;

const PAPER_VERTEX_SHADER = `
varying vec3 vW, vN; varying float vD;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }`;

const PAPER_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform float uTone, uFiber, uSnowK;
varying vec3 vW, vN; varying float vD;
void main() {
  vec3 n = normalize(vN); vec3 b = pow(abs(n), vec3(3.0)); b /= b.x + b.y + b.z;
  vec3 p = vW * 0.45;
  float fiber = texture2D(uN, p.zy).g * b.x + texture2D(uN, p.xz).g * b.y + texture2D(uN, p.xy).g * b.z;
  vec3 q = vW * 1.6;
  float fine = texture2D(uN, q.zy).g * b.x + texture2D(uN, q.xz).g * b.y + texture2D(uN, q.xy).g * b.z;
  float cloud = texture2D(uN, vW.xz * 0.14).r;
  float t = uTone + (cloud - 0.5) * 0.06 + (fiber - 0.5) * 0.12 * uFiber + (fine - 0.5) * 0.07 * uFiber;
  t = clamp(t, 0.0, 0.95);
  vec3 c = mix(uPaper, uInk, t);
  c = mix(c, uWhite, smoothstep(0.58, 0.86, fine) * 0.12 * uFiber);
  float sn = uSnow * uSnowK * smoothstep(0.34, 0.6, n.y + (fine - 0.5) * 0.7);
  c = mix(c, uWhite, sn * 0.94);
  c = mix(uPaper, c, bleed(vW.xy * 0.11 + vW.z * 0.07, 1.0));
  c = mix(c, uMist, aerial(vD, vW.y));
  gl_FragColor = vec4(c, 1.0);
}`;

const SOLID_VERTEX_SHADER = `
varying vec3 vW, vN; varying float vD; varying vec2 vT;
void main() { vT = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }`;

const SOLID_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform float uTone, uGrain, uCun, uSnowK, uFoot, uBand, uEven; uniform vec3 uCol; uniform float uColA; uniform vec2 uGrainDir;
varying vec3 vW, vN; varying float vD; varying vec2 vT;
void main() {
  vec3 n = normalize(vN); vec3 b = pow(abs(n), vec3(3.0)); b /= b.x + b.y + b.z;
  vec3 p = vW * 0.23;
  vec4 A = texture2D(uN, p.zy), B = texture2D(uN, p.xz), C = texture2D(uN, p.xy);
  float cloud = A.r * b.x + B.r * b.y + C.r * b.z;
  vec3 q = vW * 1.35;
  float fine = texture2D(uN, q.zy).r * b.x + texture2D(uN, q.xz).r * b.y + texture2D(uN, q.xy).r * b.z;
  float li = dot(n, uSun) * 0.5 + 0.5;
  float t = uTone * mix(1.32, 0.5, smoothstep(0.12, 0.95, li));
  t += (cloud - 0.5) * 0.5 * uTone + (fine - 0.5) * 0.2 * uTone;
  t += uFoot * (1.0 - smoothstep(0.0, 0.5, vW.y)) * uTone;
  float bd = vW.y + (cloud - 0.5) * 0.5 + (fine - 0.5) * 0.14; t += uBand * (smoothstep(1.36, 1.4, bd) * 0.32 + (smoothstep(1.34, 1.37, bd) - smoothstep(1.38, 1.44, bd)) * 0.12);
  float sx = t * 4.0 + fine * 0.8; float st = (floor(sx) + smoothstep(0.3, 0.7, fract(sx)) - 0.4) / 4.0; t = mix(t, st, 0.45 * smoothstep(0.2, 0.5, uTone));
  vec2 gu = uGrainDir.x > 0.5 ? vec2(vW.x + vW.z * 0.7, vW.y * 1.4) : uGrainDir.y > 0.5 ? vT : vec2(vW.y, (vW.x + vW.z) * 1.6);
  float gr = texture2D(uN, gu * vec2(0.35, 0.8)).b;
  t *= 1.0 - uGrain * smoothstep(0.5, 0.68, gr) * 0.75;
  t += uGrain * (1.0 - smoothstep(0.38, 0.52, gr)) * 0.22;
  float cu = texture2D(uN, vec2(vW.y * 0.5 + cloud * 0.12, (vW.x * 0.8 + vW.z * 0.6 + vW.y * 0.45 + fine * 0.12) * 0.5)).b;
  float cun = (1.0 - smoothstep(0.42, 0.53, cu)) * (1.0 - smoothstep(0.3, 0.78, li));
  t += uCun * cun * 0.55;
  t -= uCun * smoothstep(0.55, 0.7, cu) * 0.12;
  t = clamp(t, 0.0, 0.97);
  float sn = uSnow * uSnowK * smoothstep(0.34, 0.6, n.y + (fine - 0.5) * 0.7);
  vec3 c = mix(uPaper, uInk, t);
  c = mix(c, uCol * mix(1.12, 0.62, t), uColA * (0.55 + 0.45 * fine));
  c = mix(c, uWhite, sn * 0.94);
  c = mix(uPaper, c, mix(bleed(vW.xy * 0.11 + vW.z * 0.07, 1.0), uTint, uEven));
  c = mix(c, uMist, aerial(vD, vW.y));
  gl_FragColor = vec4(c, 1.0);
}`;

const HULL_VERTEX_SHADER = `uniform sampler2D uN; uniform float uW, uPx; varying vec3 vW; varying float vD;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelMatrix) * normal);
  float d = length(cameraPosition - w.xyz);
  float k = texture2D(uN, w.xz * 0.21 + w.y * 0.33).r;
  float wd = max(uW * (0.25 + 1.9 * smoothstep(0.3, 0.72, k)), d * uPx * 0.7);
  w.xyz += n * wd; vW = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }`;

const HULL_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `uniform float uA, uDry; varying vec3 vW; varying float vD;
void main() { float s = texture2D(uN, vec2(vW.y * 0.5 + vW.x * 0.3, (vW.x + vW.z) * 0.9)).b;
  float a = uA * mix(1.0, 1.0 - smoothstep(0.5, 0.66, s), uDry) * smoothstep(0.2, 0.6, uTint);
  gl_FragColor = vec4(mix(uInk, uMist, aerial(vD, vW.y)), a); }`;

const STROKE_VERTEX_SHADER = `
attribute vec3 aDir; attribute vec4 aS; attribute vec4 aB; attribute vec3 aC;
uniform float uPx; varying vec2 vUv; varying vec4 vB; varying vec3 vC, vW; varying float vD, vK;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vec3 dir = normalize(mat3(modelMatrix) * aDir);
  vec3 v = cameraPosition - w.xyz; float d = length(v); v /= d;
  float flat_ = aB.z;
  vec3 up = flat_ > 0.5 ? vec3(0.0, 1.0, 0.0) : v;
  vec3 side = normalize(cross(dir, up) + vec3(1e-5));
  float floorW = d * uPx * 0.62; float hw = max(aS.y, floorW);
  vK = min(1.0, aS.y / floorW); vK = mix(vK, 1.0, 0.25) * step(1e-5, aS.y);
  w.xyz += side * aS.x * hw;
  if (flat_ < 0.5) w.xyz += v * min(0.05 + d * 0.004, d * 0.4);
  vUv = vec2(aS.z, aS.x); vB = aB; vC = aC; vW = w.xyz;
  vec4 m = viewMatrix * w; vD = d; gl_Position = projectionMatrix * m;
}`;

const STROKE_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
varying vec2 vUv; varying vec4 vB; varying vec3 vC, vW; varying float vD, vK;
void main() {
  float v = vUv.y, u = vUv.x;
  float hair = texture2D(uN, vec2(u * 0.16 + vB.w, v * 0.17 + vB.w * 7.3)).b;
  float edge = texture2D(uN, vec2(u * 0.55 + vB.w * 3.0, v * 0.03 + vB.w)).r;
  float a = 1.0 - smoothstep(0.72, 1.0, abs(v) + (edge - 0.5) * 0.7);
  float dry = vB.y * (0.55 + 0.9 * texture2D(uN, vec2(u * 0.07 + vB.w, vB.w)).r);
  a *= 1.0 - smoothstep(0.62 - dry * 0.34, 0.74 - dry * 0.26, hair) * min(1.0, dry * 1.7);
  a *= vB.x * vK * (0.82 + 0.36 * edge);
  a *= smoothstep(0.25, 0.8, uTint + (edge - 0.5) * 0.4);
  a *= smoothstep(0.25, 0.7, vD);
  float f = aerial(vD, vW.y);
  gl_FragColor = vec4(mix(mix(uInk, vC, step(0.001, vC.r + vC.g + vC.b)), uMist, f), a * (1.0 - f * 0.55));
}`;

/**
 * 16 進の色文字列から Three.js の `Color` を作る。
 * `ColorManagement.enabled = false` で描画する墨の場面に合わせ、sRGB 成分を変換せずそのまま設定する。
 * @param hex 16 進の色文字列（`#rgb` または `#rrggbb`）
 * @returns Three.js の `Color`
 * @example
 * ```ts
 * const paper = createInkColor("#fbfaf4");
 * ```
 */
export function createInkColor(hex: string): ThreeColor {
  const [r, g, b] = parseHexRgb(hex);
  // constraint: scripts/check-raw-values.mts の color( 正規表現との衝突を避けるため ThreeColor へ別名 import する(2026-12-24 に scripts/check-raw-values.mts で確認)
  return new ThreeColor(r, g, b);
}

/** 墨の雑音 `DataTexture` を構築する */
function* createInkNoiseTexture(): Steps<DataTexture> {
  const pixels = yield* generateInkNoisePixels();
  const texture = new DataTexture(pixels, INK_NOISE_SIZE, INK_NOISE_SIZE, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** 全墨シェーダが共有する uniform を、既定の値で作る */
function createSharedUniforms(
  noiseTexture: DataTexture,
  atlasTexture: CanvasTexture,
): InkSharedUniforms {
  return {
    uN: { value: noiseTexture },
    uAtlas: { value: atlasTexture },
    uPaper: { value: createInkColor(INK_DEFAULT_COLORS.paper) },
    uInk: { value: createInkColor(INK_DEFAULT_COLORS.ink) },
    uMist: { value: createInkColor(INK_DEFAULT_COLORS.mist) },
    uWhite: { value: createInkColor(INK_DEFAULT_COLORS.white) },
    uGlow: { value: createInkColor(INK_DEFAULT_COLORS.white) },
    uGlowA: { value: 0 },
    uDark: { value: 0 },
    uSun: { value: new Vector3(-0.5, 0.75, 0.42).normalize() },
    uFog: { value: 27 },
    uTint: { value: 1 },
    uSnow: { value: 0 },
    uTime: { value: 0 },
    uPx: { value: 0.002 },
  };
}

/**
 * 墨の紙・面・輪郭・筆の線・葉の材質と共通 uniform をまとめて構築する。
 * 使い終えたら返り値の `dispose()` で共有テクスチャと共有マテリアルを解放する。
 * @returns 墨の材質ツールキット。雑音の画素とアトラスのタイルの間で止まれる
 * @example
 * ```ts
 * const ink = yield* createInkToolkit();
 * const stoneMat = ink.createSolidMaterial({ tone: 0.7, cun: 0.95 });
 * ```
 */
export function* createInkToolkit(): Steps<InkToolkit> {
  const noiseTexture = yield* createInkNoiseTexture();
  yield;
  const atlasTexture = yield* createInkAtlasTexture();
  const uniforms = createSharedUniforms(noiseTexture, atlasTexture);

  const strokeMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms,
    vertexShader: STROKE_VERTEX_SHADER,
    fragmentShader: STROKE_FRAGMENT_SHADER,
  });

  const quadGeometry = new PlaneGeometry(1, 1);
  const sharedLeafMaterial = createLeafMaterial(uniforms, INK_COMMON_GLSL);

  const createPaperMaterial = (options: PaperMaterialOptions = {}): ShaderMaterial =>
    new ShaderMaterial({
      vertexShader: PAPER_VERTEX_SHADER,
      fragmentShader: PAPER_FRAGMENT_SHADER,
      side: options.side ?? FrontSide,
      uniforms: {
        ...uniforms,
        uTone: { value: options.tone ?? 0.05 },
        uFiber: { value: options.fiber ?? 0.65 },
        uSnowK: { value: options.snow ?? 0.45 },
      },
    });

  const createSolidMaterial = (options: SolidMaterialOptions = {}): ShaderMaterial =>
    new ShaderMaterial({
      vertexShader: SOLID_VERTEX_SHADER,
      fragmentShader: SOLID_FRAGMENT_SHADER,
      side: options.side ?? FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      uniforms: {
        ...uniforms,
        uTone: { value: options.tone ?? 0.5 },
        uGrain: { value: options.grain ?? 0 },
        uCun: { value: options.cun ?? 0 },
        uSnowK: { value: options.snow ?? 1 },
        uFoot: { value: options.foot ?? 0 },
        uBand: { value: options.band ?? 0 },
        uEven: { value: options.evenTint ? 1 : 0 },
        uCol: { value: createInkColor(options.color ?? INK_DEFAULT_COLORS.solidTint) },
        uColA: { value: options.colorAlpha ?? 0 },
        uGrainDir: { value: new Vector2(options.across ? 1 : 0, options.useUv ? 1 : 0) },
      },
    });

  const createHullMaterial = (options: HullOptions = {}): ShaderMaterial =>
    new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...uniforms,
        uW: { value: options.width ?? 0.03 },
        uA: { value: options.alpha ?? 0.9 },
        uDry: { value: options.dry ?? 0.5 },
      },
      vertexShader: HULL_VERTEX_SHADER,
      fragmentShader: HULL_FRAGMENT_SHADER,
    });

  const createInkedMesh = (
    geometry: BufferGeometry,
    material: ShaderMaterial,
    hull: HullOptions = {},
  ): Group => {
    const group = new Group();
    const fill = new Mesh(geometry, material);
    const outline = new Mesh(geometry, createHullMaterial(hull));
    outline.renderOrder = 2;
    group.add(fill, outline);
    return group;
  };

  const createStrokeMesh = (
    data: StrokeBufferData,
    at: Point3 = [0, 0, 0],
    renderOrder = 2,
  ): Mesh => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(data.positions, 3));
    geometry.setAttribute("aDir", new Float32BufferAttribute(data.directions, 3));
    geometry.setAttribute("aS", new Float32BufferAttribute(data.sizes, 4));
    geometry.setAttribute("aB", new Float32BufferAttribute(data.brushes, 4));
    geometry.setAttribute("aC", new Float32BufferAttribute(data.colors, 3));
    geometry.setIndex([...data.indices]);
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 0.6;
    const mesh = new Mesh(geometry, strokeMaterial);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.renderOrder = renderOrder;
    return mesh;
  };

  return {
    uniforms,
    createPaperMaterial,
    createSolidMaterial,
    createInkedMesh,
    createStrokeMesh,
    createLeafMesh: (items, options = {}) => {
      if (!options.fall && !options.glow) {
        return createLeafMesh(items, quadGeometry, sharedLeafMaterial, options);
      }
      const material = createLeafMaterial(uniforms, INK_COMMON_GLSL, options);
      const mesh = createLeafMesh(items, quadGeometry, material, options);
      mesh.frustumCulled = false;
      return mesh;
    },
    dispose: () => {
      noiseTexture.dispose();
      atlasTexture.dispose();
      strokeMaterial.dispose();
      sharedLeafMaterial.dispose();
      quadGeometry.dispose();
    },
  };
}
