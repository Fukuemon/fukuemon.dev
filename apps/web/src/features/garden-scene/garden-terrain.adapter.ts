import {
  BackSide,
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from "three";
import { DESIGN, MOUNTAINS, ridgeY, steppingStoneRadius } from "../../domain/layout";
import { type Season, type TimeOfDay } from "../../domain/season";
import { present } from "../../shared/lib/present.logic";
import { rng } from "../../shared/lib/rng";
import type { Steps } from "./ink/steps.logic";
import { createRockGeometry } from "./ink/ink-geometry.adapter";
import { TAU, type Point3 } from "./ink/ink-geometry.logic";
import { INK_COMMON_GLSL, createInkColor, type InkToolkit } from "./ink/ink-materials.adapter";
import { createStrokeBuilder } from "./ink/ink-strokes.logic";
import {
  INK_MASK_BASE_FILL,
  INK_MOUNTAIN_TINTS,
  INK_SEASON_PALETTES,
  INK_TIME_PALETTES,
  INK_WATER_COLOR,
  inkBlackRgba,
  inkChannelRgba,
  mixSrgbHex,
} from "./ink/scene-colors.logic";
import {
  GATE_ROCKS,
  type MossSpot,
  type RockSpec,
  SAND_ISLES,
  SAND_ROCKS,
  SCENIC_ROCKS,
  SCROLL_GROUND_BOUNDS,
  SCROLL_POND,
  SCROLL_SAND,
  SCROLL_STEPS,
  isInSand,
  isInSandIsleRing,
  isOnBridge,
  rockGroundY,
} from "./garden-layout.logic";

const SKY_CANVAS_W = 4096;
const SKY_CANVAS_H = 768;
const SKY_HORIZON_BOTTOM = 96;
const FRONT_MOUNTAIN_ALPHAS: readonly number[] = [0.34, 0.24];

const SKY_VERTEX_SHADER = `
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
}`;

const SKY_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform sampler2D uM;
uniform vec3 uMt, uO, uOc;
uniform float uOr, uMa, uH, uB;
varying vec3 vP;
void main() {
  vec3 d = normalize(vP);
  float th = atan(d.x, -d.z);
  float r = length(d.xz);
  float el = d.y / max(r, 0.02);
  float n = textureLod(uN, vec2(th * 0.4774648, el * 0.42), 1.0).r;
  float f = textureLod(uN, vec2(th * 1.909859, el * 1.6), 0.5).r;
  vec3 c = mix(uPaper, uMist, 1.0 - smoothstep(0.0, 0.5, el));
  float gl = uGlowA * exp(-pow(max(el - 0.02, 0.0) * 3.4, 1.4)) * (0.55 + 0.9 * (n - 0.2));
  if (uOr > 0.0) gl *= 0.45 + 0.75 * smoothstep(-0.3, 1.0, dot(d, uO));
  c = mix(c, uGlow, clamp(gl, 0.0, 0.85));
  c = mix(c, uInk, smoothstep(0.28, 1.1, el + (n - 0.5) * 0.5) * mix(0.1, 0.3, uDark) * smoothstep(0.35, 0.7, n + 0.12));
  if (uOr > 0.0) {
    float o = acos(clamp(dot(d, uO), -1.0, 1.0));
    float e = uOr * (1.0 + (f - 0.5) * 0.07);
    c = mix(c, uOc, 0.35 * exp(-max(o - uOr, 0.0) * 13.0));
    c = mix(c, uOc, (1.0 - smoothstep(e - 0.0025, e + 0.0025, o)) * (0.78 + 0.4 * (f - 0.3)));
  }
  float a = texture2D(uM, vec2(th / 6.2831853 + 0.5, (el + uB) / uH)).a * step(-uB, el) * step(el, uH - uB);
  float mm = a * (0.7 + 0.7 * (f - 0.15)) * smoothstep(-0.02, 0.11, el + (n - 0.5) * 0.05);
  vec3 mc = mix(uInk, uMt, uMa);
  c = mix(c, mix(mc, uWhite, uSnow * smoothstep(0.07, 0.2, el) * 0.55), clamp(mm, 0.0, 0.8) * smoothstep(0.1, 0.6, uTint + n * 0.3));
  gl_FragColor = vec4(c, 1.0);
}`;

const GROUND_VERTEX_SHADER = `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const GROUND_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform sampler2D uMask;
uniform vec3 uMoss;
uniform vec4 uG;
varying vec3 vW;
void main() {
  float n = texture2D(uN, vW.xz * 0.11).r;
  float m = texture2D(uN, vW.zx * 0.43).r;
  float f = texture2D(uN, vW.xz * 1.7).g;
  vec2 q = (vW.xz + (vec2(n, m) - 0.5) * 1.5 - uG.xy) / uG.zw;
  vec3 k = texture2D(uMask, q).rgb * step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  float moss = smoothstep(0.22, 0.42, k.r + (m - 0.5) * 0.3);
  float rim = moss * (1.0 - smoothstep(0.42, 0.66, k.r + (m - 0.5) * 0.3));
  vec3 c = uPaper;
  float t = 0.02 + max(0.0, n - 0.52) * 0.22 + (f - 0.5) * 0.022;
  t += moss * (0.15 + (m - 0.5) * 0.4 + (f - 0.5) * 0.2) + rim * 0.1;
  t += smoothstep(0.3, 0.7, k.b) * 0.06;
  t *= 1.0 - uSnow * 0.75;
  c = mix(c, uInk, clamp(t, 0.0, 0.8));
  c = mix(c, uMoss, moss * 0.36 * (1.0 - uSnow * 0.8) * (0.6 + 0.6 * n));
  c = mix(c, uWhite, uSnow * 0.5);
  c = mix(uPaper, c, smoothstep(0.1, 0.9, uTint + (n - 0.5) * 0.6));
  gl_FragColor = vec4(mix(c, uMist, aerial(distance(cameraPosition, vW), 0.3)), 1.0);
}`;

const WATER_VERTEX_SHADER = `
varying vec3 vP, vW;
void main() {
  vP = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const WATER_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform vec3 uC;
varying vec3 vP, vW;
void main() {
  float r = length(vP.xz);
  vec2 dr = vec2(uTime * 0.006, 0.0);
  float s = texture2D(uN, vec2(vW.x * 0.05, vW.z * 0.32) + dr).b;
  float n = texture2D(uN, vW.xz * 0.12 - dr).r;
  float t = 0.13
    + smoothstep(0.55, 1.0, r + (n - 0.5) * 0.4) * 0.42
    + smoothstep(0.56, 0.68, s) * 0.16
    - (1.0 - smoothstep(0.34, 0.46, s)) * 0.12
    + (n - 0.5) * 0.2;
  vec3 c = mix(uPaper, uInk, clamp(t, 0.0, 0.8));
  c = mix(c, uC, 0.3);
  vec3 v = normalize(cameraPosition - vW);
  c = mix(c, uMist, 0.35 * pow(1.0 - v.y, 3.0));
  gl_FragColor = vec4(mix(mix(uPaper, c, smoothstep(0.2, 0.9, uTint)), uMist, aerial(distance(cameraPosition, vW), 0.2)), 1.0);
}`;

function* createMountainTexture(): Steps<CanvasTexture> {
  const canvas = document.createElement("canvas");
  canvas.width = SKY_CANVAS_W;
  canvas.height = SKY_CANVAS_H;
  const ctx = present(canvas.getContext("2d"));
  const rand = rng(31);
  const horizon = SKY_CANVAS_H - SKY_HORIZON_BOTTOM;
  const scale = SKY_CANVAS_W / TAU;
  const focal = DESIGN.h / 2 / Math.tan((DESIGN.fov * Math.PI) / 360);
  const xOfAngle = (theta: number): number => (theta / TAU + 0.5) * SKY_CANVAS_W;

  const drawRange = (
    points: readonly (readonly [number, number])[],
    alpha: number,
    lineAlpha: number,
  ): void => {
    const top = Math.min(...points.map((p) => p[1]));
    const first = present(points[0]);
    const last = present(points[points.length - 1]);
    for (const j of [0, 1, 2] as const) {
      const grad = ctx.createLinearGradient(0, top, 0, horizon + 24);
      grad.addColorStop(0, inkBlackRgba(alpha * 0.55));
      grad.addColorStop(0.45, inkBlackRgba(alpha * 0.26));
      grad.addColorStop(1, inkBlackRgba(0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(first[0], horizon + 24);
      for (let i = 0; i < points.length; i++) {
        const p = present(points[i]);
        ctx.lineTo(p[0], p[1] + j * 9 + Math.sin(i * 0.4 + j) * 2 * j);
      }
      ctx.lineTo(last[0], horizon + 24);
      ctx.fill();
    }
    for (let h = 0; h < 5; h++) {
      ctx.beginPath();
      const i0 = Math.floor(rand() * points.length * 0.12);
      const i1 = points.length - Math.floor(rand() * points.length * 0.12);
      for (let i = i0; i < i1; i++) {
        const p = present(points[i]);
        ctx.lineTo(p[0], p[1] + (h - 2) * 0.8 + Math.sin(i * 0.23 + h) * 0.6);
      }
      ctx.strokeStyle = inkBlackRgba(lineAlpha * (0.2 + rand() * 0.3));
      ctx.lineWidth = 0.8 + rand();
      ctx.stroke();
    }
  };

  for (let k = 0; k < 9; k++) {
    const center = 0.95 + (k / 9) * (TAU - 1.9) + rand() * 0.2;
    const width = 0.28 + rand() * 0.25;
    const height = 0.06 + rand() * 0.12;
    const pts: (readonly [number, number])[] = [];
    for (let i = 0; i <= 80; i++) {
      const u = (i / 80) * 2 - 1;
      const th = center + u * width * 1.9;
      let xx = xOfAngle(th > Math.PI ? th - TAU : th);
      const firstX = pts[0]?.[0];
      if (firstX !== undefined && xx < firstX) xx += SKY_CANVAS_W;
      pts.push([
        xx,
        horizon - scale * height * (Math.exp(-u * u * 4.2) + 0.13 * Math.sin(u * 7 + k)) + 6,
      ]);
    }
    ctx.save();
    drawRange(pts, 0.17, 0.5);
    ctx.translate(-SKY_CANVAS_W, 0);
    drawRange(pts, 0.17, 0.5);
    ctx.restore();
    yield;
  }

  for (const [index, mountain] of MOUNTAINS.entries()) {
    const pts: (readonly [number, number])[] = [];
    for (let x = mountain.x0; x <= mountain.x1; x += 9) {
      const th = Math.atan((x - DESIGN.w / 2) / focal);
      pts.push([
        xOfAngle(th),
        horizon - ((DESIGN.h / 2 - ridgeY(mountain, x)) / focal) * Math.cos(th) * scale,
      ]);
    }
    drawRange(pts, FRONT_MOUNTAIN_ALPHAS[index] ?? 0.24, 1);
    yield;
  }

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.colorSpace = NoColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  return texture;
}

/**
 * 全周囲の空と、`domain/layout.ts` の `MOUNTAINS` および後ろ・横の山並みを含む天球メッシュを構築する。
 * 縦長画面でも門の上の空が切れないよう、`SphereGeometry` を `depthWrite: false`・`depthTest: false`・`frustumCulled: false` で置く。
 * @param toolkit 墨の材質ツールキット
 * @param season 季節（山並みの淡彩を決める）
 * @param time 時間帯（日か月の位置と色を決める）
 * @returns 空と遠景山並みの天球メッシュ
 * @example
 * ```ts
 * scene.add(yield* createScrollSky(toolkit, "spring", "day"));
 * ```
 */
export function* createScrollSky(
  toolkit: InkToolkit,
  season: Season,
  time: TimeOfDay,
): Steps<Mesh> {
  const mountainTexture = yield* createMountainTexture();
  const tint = INK_MOUNTAIN_TINTS[season];
  const scale = SKY_CANVAS_W / TAU;
  const { orb, white } = INK_TIME_PALETTES[time];
  const orbDirection = new Vector3();
  if (orb) {
    orbDirection
      .set(Math.sin(orb.azimuth), Math.tan(orb.elevation), -Math.cos(orb.azimuth))
      .normalize();
  }
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...toolkit.uniforms,
      uM: { value: mountainTexture },
      uO: { value: orbDirection },
      uOr: { value: orb?.radius ?? 0 },
      uOc: { value: createInkColor(orb?.color ?? white) },
      uMt: { value: createInkColor(tint.color) },
      uMa: { value: tint.alpha },
      uH: { value: SKY_CANVAS_H / scale },
      uB: { value: SKY_HORIZON_BOTTOM / scale },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
  });
  const mesh = new Mesh(new SphereGeometry(200, 48, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
  return mesh;
}

function createGroundMaskTexture(mossSpots: readonly MossSpot[]): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 928;
  const ctx = present(canvas.getContext("2d"));
  const pxPerMeter = 16;

  ctx.fillStyle = INK_MASK_BASE_FILL;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "lighter";

  const drawBlob = (
    x: number,
    z: number,
    rx: number,
    rz: number,
    channel: "r" | "b",
    strength = 1,
  ): void => {
    ctx.save();
    ctx.translate(
      (x - SCROLL_GROUND_BOUNDS.x0) * pxPerMeter,
      (z - SCROLL_GROUND_BOUNDS.z0) * pxPerMeter,
    );
    ctx.scale(rx * pxPerMeter, rz * pxPerMeter);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, inkChannelRgba(channel, strength));
    grad.addColorStop(0.6, inkChannelRgba(channel, strength * 0.8));
    grad.addColorStop(1, inkChannelRgba(channel, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };

  for (const spot of mossSpots) {
    drawBlob(
      spot.x,
      spot.z,
      spot.radius,
      spot.radius * (spot.aspect ?? 0.7),
      "r",
      spot.strength ?? 1,
    );
  }
  drawBlob(SCROLL_POND.x, SCROLL_POND.z, SCROLL_POND.rx * 1.45, SCROLL_POND.rz * 1.5, "b", 1);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  return texture;
}

/**
 * 庭の道の端から端まで途切れない地面メッシュと下絵マスクを構築する。
 * 苔スポットは呼び出し側から `mossSpots` で受け取る。
 * @param toolkit 墨の材質ツールキット
 * @param season 季節（下絵の苔色を決める）
 * @param mossSpots 地面の下絵へにじませる苔スポット一覧（既定は空配列）
 * @returns 地面メッシュ
 * @example
 * ```ts
 * scene.add(createScrollGround(toolkit, "spring"));
 * ```
 */
export function createScrollGround(
  toolkit: InkToolkit,
  season: Season,
  mossSpots: readonly MossSpot[] = [],
): Mesh {
  const maskTexture = createGroundMaskTexture(mossSpots);
  const geometry = new PlaneGeometry(130, 130);
  geometry.rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    uniforms: {
      ...toolkit.uniforms,
      uMask: { value: maskTexture },
      uMoss: { value: createInkColor(INK_SEASON_PALETTES[season].moss) },
      uG: {
        value: new Vector4(
          SCROLL_GROUND_BOUNDS.x0,
          SCROLL_GROUND_BOUNDS.z0,
          SCROLL_GROUND_BOUNDS.w,
          SCROLL_GROUND_BOUNDS.h,
        ),
      },
    },
    vertexShader: GROUND_VERTEX_SHADER,
    fragmentShader: GROUND_FRAGMENT_SHADER,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = -1;
  return mesh;
}

function addRock(
  parent: Group,
  toolkit: InkToolkit,
  stoneMat: ShaderMaterial,
  spec: RockSpec,
): void {
  const mesh = toolkit.createInkedMesh(
    createRockGeometry(spec.seed, [spec.sx, spec.sy, spec.sz], {
      detail: spec.detail ?? 5,
      cuts: spec.cuts ?? 10,
    }),
    stoneMat,
    { width: 0.02 + spec.sx * 0.026, alpha: 0.95, dry: 0.5 },
  );
  mesh.position.set(spec.x, rockGroundY(spec.sy, spec.sink), spec.z);
  mesh.rotation.y = spec.seed;
  parent.add(mesh);
}

function* addSteppingStones(
  parent: Group,
  stepMat: ShaderMaterial,
  groundLines: ReturnType<typeof createStrokeBuilder>,
): Steps<void> {
  for (let index = 0; index < SCROLL_STEPS.length; index++) {
    const [x, z] = present(SCROLL_STEPS[index]);
    const r = steppingStoneRadius(index);
    const stone = new Mesh(
      createRockGeometry(100 + index, [r, 0.09, r * 0.8], { detail: 3, cuts: 7 }),
      stepMat,
    );
    stone.position.set(x, 0, z);
    parent.add(stone);

    groundLines.ring(x, 0.055, z, r * 0.99, r * 0.8, {
      width: 0.045,
      alpha: 0.85,
      dry: 0.65,
      taperOut: 0.3,
      jitter: 0.07,
    });
    groundLines.ring(x, 0.012, z, r * 1.22, r * 1.02, {
      width: 0.016,
      alpha: 0.4,
      dry: 0.9,
      jitter: 0.04,
    });

    const rand = rng(Math.round((index + 3) * 1000) + 77);
    for (let k = 0; k < 2; k++) {
      const a = rand() * 6;
      groundLines.add(
        [
          [x + Math.cos(a) * r * 0.5, 0.075, z + Math.sin(a) * r * 0.4],
          [x + rand() * 0.1, 0.08, z],
          [x - Math.cos(a + 0.5) * r * 0.4, 0.075, z - Math.sin(a + 0.5) * r * 0.3],
        ],
        { flat: true, width: 0.014, alpha: 0.6, dry: 0.7 },
      );
    }
    yield;
  }
}

function* addSandRakeStrokes(parent: Group, toolkit: InkToolkit): Steps<void> {
  const rings = 5;
  const step = 0.17;
  const rake = createStrokeBuilder(53);
  for (const [cx, cz, rx, rz] of SAND_ISLES) {
    for (let r = 0; r <= rings; r++) {
      rake.ring(cx, 0.012, cz, rx + r * step, rz + r * step, {
        ringPoints: 40,
        sweepAngle: TAU * 1.01,
        width: 0.062,
        alpha: 0.42,
        dry: 0.45,
        taperIn: 0.02,
        taperOut: 0.04,
        jitter: 0.008,
      });
      yield;
    }
  }
  for (let z = SCROLL_SAND.z - SCROLL_SAND.rz; z <= SCROLL_SAND.z + SCROLL_SAND.rz; z += step) {
    let run: Point3[] = [];
    const flush = (): void => {
      if (run.length > 3) {
        rake.add(
          [
            present(run[0]),
            present(run[Math.floor(run.length / 3)]),
            present(run[Math.floor((run.length * 2) / 3)]),
            present(run[run.length - 1]),
          ],
          {
            flat: true,
            width: 0.062,
            alpha: 0.36,
            dry: 0.5,
            taperIn: 0.03,
            taperOut: 0.06,
            segments: Math.min(40, run.length),
          },
        );
      }
      run = [];
    };
    for (let x = SCROLL_SAND.x - SCROLL_SAND.rx; x <= SCROLL_SAND.x + SCROLL_SAND.rx; x += 0.14) {
      if (isInSand(x, z) && !isInSandIsleRing(x, z, rings, step)) {
        run.push([x, 0.012, z + Math.sin(x * 0.55) * 0.05]);
      } else {
        flush();
      }
    }
    flush();
    yield;
  }

  const edgePoints: Point3[] = [];
  for (let k = 0; k < 40; k++) {
    const t = (k / 40) * TAU;
    const cs = Math.cos(t);
    const sn = Math.sin(t);
    const q = 1 / Math.cbrt(Math.abs(cs) ** 3 + Math.abs(sn) ** 3);
    edgePoints.push([
      SCROLL_SAND.x + cs * q * SCROLL_SAND.rx * 1.02,
      0.03,
      SCROLL_SAND.z + sn * q * SCROLL_SAND.rz * 1.03,
    ]);
  }
  for (let k = 0; k < 4; k++) {
    const slice = edgePoints.slice(k * 10, k * 10 + 11);
    const arc = k === 3 ? [...slice, present(edgePoints[0])] : slice;
    rake.add(arc, {
      flat: true,
      width: 0.09,
      alpha: 0.75,
      dry: 0.7,
      taperIn: 0.05,
      taperOut: 0.15,
    });
  }
  yield;
  parent.add(toolkit.createStrokeMesh(rake.build(), [0, 0, 0], 1));
}

/**
 * 門前の石、飛び石、枯山水の石と砂紋（輪・直線・縁）、および景石を構築する。
 * @param toolkit 墨の材質ツールキット
 * @returns 石・飛び石・砂紋をまとめたグループと共有の石マテリアル
 * @example
 * ```ts
 * const { group, stoneMat } = yield* createScrollStonesAndSand(toolkit);
 * scene.add(group);
 * ```
 */
export function* createScrollStonesAndSand(
  toolkit: InkToolkit,
): Steps<Readonly<{ group: Group; stoneMat: ShaderMaterial }>> {
  const group = new Group();
  const stoneMat = toolkit.createSolidMaterial({ tone: 0.7, cun: 0.95, foot: 0.35, snow: 1 });
  const stepMat = toolkit.createSolidMaterial({ tone: 0.72, cun: 0.3, snow: 0.35 });

  for (const rock of GATE_ROCKS) {
    addRock(group, toolkit, stoneMat, rock);
    yield;
  }
  const groundLines = createStrokeBuilder(41);
  for (let r = 0; r < 3; r++) {
    groundLines.ring(-2.75, 0.01, 3.95, 1.05 + r * 0.24, 0.62 + r * 0.17, {
      startAngle: 0.1,
      sweepAngle: Math.PI * 0.95,
      width: 0.018,
      alpha: 0.42,
      dry: 0.9,
    });
  }
  yield* addSteppingStones(group, stepMat, groundLines);
  group.add(toolkit.createStrokeMesh(groundLines.build(), [0, 0, 0], 1));
  for (const rock of SAND_ROCKS) {
    addRock(group, toolkit, stoneMat, rock);
    yield;
  }
  yield* addSandRakeStrokes(group, toolkit);
  for (const rock of SCENIC_ROCKS) {
    addRock(group, toolkit, stoneMat, rock);
    yield;
  }

  return { group, stoneMat };
}

/**
 * 池の水面シェーダー、波紋筆線、および橋と重ならない周囲の石を構築する。
 * @param toolkit 墨の材質ツールキット
 * @param stoneMat 周囲の石で共有する墨の石マテリアル
 * @param time 時間帯（夜の池の淡彩を霞へ寄せる）
 * @returns 池と周囲の石をまとめたグループ
 * @example
 * ```ts
 * scene.add(yield* createScrollPond(toolkit, stoneMat, "day"));
 * ```
 */
export function* createScrollPond(
  toolkit: InkToolkit,
  stoneMat: ShaderMaterial,
  time: TimeOfDay,
): Steps<Group> {
  const group = new Group();
  const palette = INK_TIME_PALETTES[time];
  const waterHex =
    time === "night" ? mixSrgbHex(INK_WATER_COLOR, palette.mist, 0.5) : INK_WATER_COLOR;

  const waterGeo = new CircleGeometry(1, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new ShaderMaterial({
    uniforms: {
      ...toolkit.uniforms,
      uC: { value: createInkColor(waterHex) },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
  });
  const water = new Mesh(waterGeo, waterMat);
  water.position.set(SCROLL_POND.x, 0.015, SCROLL_POND.z);
  water.scale.set(SCROLL_POND.rx, 1, SCROLL_POND.rz);
  group.add(water);

  const ripples = createStrokeBuilder(61);
  const rand = rng(62);
  for (let k = 0; k < 34; k++) {
    const a = rand() * TAU;
    const q = Math.sqrt(rand()) * 0.86;
    const x = SCROLL_POND.x + Math.cos(a) * q * SCROLL_POND.rx;
    const z = SCROLL_POND.z + Math.sin(a) * q * SCROLL_POND.rz;
    const len = 0.4 + rand() * 1.0;
    ripples.add(
      [
        [x - len, 0.03, z],
        [x - len * 0.3, 0.03, z + 0.05],
        [x + len * 0.3, 0.03, z - 0.04],
        [x + len, 0.03, z + 0.02],
      ],
      { flat: true, width: 0.028, alpha: 0.5, dry: 0.8, taperIn: 0.3, taperOut: 0.4, segments: 10 },
    );
  }
  group.add(toolkit.createStrokeMesh(ripples.build(), [0, 0, 0], 1));
  yield;

  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU + 0.1;
    const x = SCROLL_POND.x + Math.cos(a) * (SCROLL_POND.rx + 0.16);
    const z = SCROLL_POND.z + Math.sin(a) * (SCROLL_POND.rz + 0.16);
    if (isOnBridge(x, z, -0.45)) continue;
    const s = 0.2 + rand() * rand() * 0.4;
    addRock(group, toolkit, stoneMat, {
      seed: 200 + k,
      x,
      z,
      sx: s * 1.25,
      sy: s * (0.5 + rand() * 0.5),
      sz: s,
      sink: 0.35,
      detail: 3,
    });
    yield;
  }

  return group;
}

const MIST_VERTEX_SHADER = `
varying vec2 vUv; varying float vD;
void main() {
  vUv = uv;
  vec3 r = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  vec4 w = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec2 s = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  w.xyz += r * position.x * s.x + vec3(0.0, position.y * s.y, 0.0);
  vec4 m = viewMatrix * w; vD = length(m.xyz); gl_Position = projectionMatrix * m;
}`;

const MIST_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform float uA, uSeed;
varying vec2 vUv; varying float vD;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float n = texture2D(uN, vec2(vUv.x * 0.6 + uSeed + uTime * 0.004, vUv.y * 0.28 + uSeed)).r;
  float m = texture2D(uN, vec2(vUv.x * 1.6 - uTime * 0.003, vUv.y * 0.5 + uSeed)).r;
  float a = (1.0 - smoothstep(0.35, 1.0, abs(p.x))) * (1.0 - smoothstep(0.08, 0.95, abs(p.y + (n - 0.5) * 0.9) + (m - 0.5) * 0.5));
  gl_FragColor = vec4(uMist, a * uA * smoothstep(3.0, 8.0, vD) * smoothstep(0.3, 1.0, uTint));
}`;

/** 霞の帯の中心 `[x, y, z]`、幅、高さ、濃さ（m） */
const MIST_BANDS: readonly (readonly [number, number, number, number, number, number])[] = [
  [-6, 1.5, -17.6, 17, 1.9, 0.72],
  [-10, 3.4, -24, 19, 2.6, 0.9],
  [-3, 0.9, -24.5, 15, 1.4, 0.8],
  [6, 1.6, -34.4, 26, 2.4, 0.85],
  [9, 2.6, -15.2, 16, 1.6, 0.6],
  [-8, 2.2, -13.8, 13, 1.4, 0.55],
  [0, 3.2, -36, 34, 2.6, 0.9],
];

/**
 * 庭の奥にたなびく霞の帯を構築する。帯は常にカメラの正面を向く。
 * @param toolkit 墨の材質ツールキット
 * @returns 霞の帯のグループ
 * @example
 * ```ts
 * scene.add(createScrollMist(toolkit));
 * ```
 */
export function createScrollMist(toolkit: InkToolkit): Group {
  const group = new Group();
  const geometry = new PlaneGeometry(1, 1);
  for (const [x, y, z, w, h, alpha] of MIST_BANDS) {
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        ...toolkit.uniforms,
        uA: { value: alpha },
        uSeed: { value: Math.abs(Math.sin(x * 3 + z)) },
      },
      vertexShader: MIST_VERTEX_SHADER,
      fragmentShader: MIST_FRAGMENT_SHADER,
    });
    const band = new Mesh(geometry, material);
    band.position.set(x, y, z);
    band.scale.set(w, h, 1);
    band.renderOrder = 3;
    group.add(band);
  }
  return group;
}
