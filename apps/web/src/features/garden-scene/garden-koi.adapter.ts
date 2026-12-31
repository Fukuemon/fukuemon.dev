import {
  DoubleSide,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector4,
  type BufferGeometry,
} from "three";
import {
  initialKoiState,
  stepKoi,
  touchKoi,
  type KoiDemand,
  type KoiState,
} from "./garden-koi.logic";
import { SCROLL_POND, SCROLL_SAND } from "./garden-layout.logic";
import { acceptsPress, exceedsSlop, pressedPoint, type PressStart } from "./garden-press.logic";
import { INK_COMMON_GLSL, createInkColor, type InkToolkit } from "./ink/ink-materials.adapter";
import { INK_KOI_COLORS } from "./ink/scene-colors.logic";
import { type ScrollPose } from "./scroll-camera.logic";

const FISH_VERTEX_SHADER = `
uniform float uW;
varying vec2 vQ; varying vec3 vW;
void main() {
  vQ = uv * 2.0 - 1.0;
  vec3 p = position;
  float t = 1.0 - uv.y;
  p.x += sin(uW - t * 4.2) * 0.16 * t * t;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FISH_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform vec3 uA, uB; uniform float uS;
varying vec2 vQ; varying vec3 vW;
void main() {
  float y = vQ.y, x = abs(vQ.x);
  float n = texture2D(uN, vQ * vec2(0.13, 0.2) + uS).r, f = texture2D(uN, vQ * vec2(0.5, 0.35) + uS).r;
  float w = y > -0.5 ? 0.34 * pow(max(0.0, 1.0 - pow(abs((y - 0.22) / 0.8), 2.3)), 0.7) + 0.02 : 0.05 + (-0.5 - y) * 0.75;
  float tail = y > -0.5 ? 1.0 : smoothstep(0.0, 0.1, x - (-0.72 - y) * 1.1);
  float a = (1.0 - smoothstep(w - 0.05, w + 0.04, x + (f - 0.5) * 0.06)) * tail * smoothstep(-1.0, -0.86, y);
  float fin = smoothstep(0.4, 0.0, abs(y - 0.34 + (x - 0.3) * 0.9) * 4.0) * step(w - 0.06, x) * smoothstep(0.74, 0.55, x);
  a = max(a, fin * 0.55);
  vec3 c = mix(uA, uB, smoothstep(0.5, 0.56, n + (y > 0.55 ? 0.05 : 0.0)) * step(-0.5, y));
  c = mix(c, uInk, 0.5 * smoothstep(w - 0.13, w, x) + 0.16 * smoothstep(0.55, 0.7, f));
  c = mix(c, uMist, uDark * 0.35);
  gl_FragColor = vec4(mix(c, uMist, aerial(distance(cameraPosition, vW), 0.2)), a * 0.9 * smoothstep(0.4, 0.9, uTint));
}`;

const RING_VERTEX_SHADER = `
varying vec2 vQ; varying vec3 vW;
void main() {
  vQ = uv * 2.0 - 1.0;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** `uArea` は、輪を切り抜く範囲の中心と半径 `[x, z, rx, rz]` */
const RING_FRAGMENT_SHADER =
  INK_COMMON_GLSL +
  `
uniform float uAge, uSand; uniform vec4 uArea;
varying vec2 vQ; varying vec3 vW;
void main() {
  float r = length(vQ), n = texture2D(uN, vW.xz * 0.3).r, th = atan(vQ.y, vQ.x);
  float dry = smoothstep(0.62, 0.42, texture2D(uN, vec2(th * 0.32, r * 1.6)).b);
  r += (n - 0.5) * 0.03;
  vec2 e = (vW.xz - uArea.xy) / uArea.zw;
  if (uSand > 0.5) {
    vec2 q = abs(e);
    float inside = 1.0 - smoothstep(0.94, 1.0, pow(q.x, 3.0) + pow(q.y, 3.0));
    float fade = 1.0 - smoothstep(8.0, 11.0, uAge);
    float k = r * 5.0;
    float line = smoothstep(0.17, 0.09, abs(fract(k) - 0.5 + (n - 0.5) * 0.2)) * step(0.5, k);
    float seen = smoothstep(0.0, 0.04, uAge * 0.62 - r - fract(th / 6.2831853 + 0.25) * 0.16);
    float disc = 1.0 - smoothstep(0.95, 1.0, r);
    vec3 c = mix(uPaper, uInk, line * (0.2 + 0.32 * dry));
    c = mix(c, uMist, aerial(distance(cameraPosition, vW), 0.2));
    gl_FragColor = vec4(c, seen * disc * inside * fade);
  } else {
    float a = 0.0;
    for (int i = 0; i < 3; i++) {
      float t = uAge - float(i) * 0.32;
      if (t > 0.0) a += smoothstep(0.045, 0.0, abs(r - 0.95 * (1.0 - exp(-t * 1.1)))) * (1.0 - smoothstep(0.6, 2.6, t));
    }
    gl_FragColor = vec4(mix(uInk, uMist, 0.2), clamp(a, 0.0, 1.0) * (0.3 + 0.5 * dry) * step(dot(e, e), 0.97));
  }
}`;

/**
 * この中を押したときは、池と砂の反応にしない。操作する要素、拡大の面、本文の紙の塊、移動帯、ヘッダー、フッターである。
 * 本文のカードと巻末の要素は画面の全体を覆うので含めない。含めると、狭い画面で池も砂も押せない。
 */
const BLOCKING_SELECTOR =
  "a, button, summary, input, select, textarea, label, dialog, [popover], [data-garden-margin], [data-garden-nav], [data-site-header], [data-top-footer]";

type KoiMesh = Mesh<BufferGeometry, ShaderMaterial>;

/** 鯉と砂の接続に使う、庭の側の値 */
export type KoiContext = Readonly<{
  canvas: HTMLCanvasElement;
  /** 本文を包む要素。押す操作の click を受ける */
  surface: HTMLElement;
  /** abort すると、listener を外してカーソルを戻す */
  signal: AbortSignal;
  /** 今のカメラの姿勢。イントロ、場所の移動、アニメーションがオフの間は null */
  pose: () => ScrollPose | null;
  /** 波紋か砂の輪を付けた後に呼ぶ */
  onTouch: () => void;
}>;

/** 庭に足す鯉と、波紋と砂の輪 */
export type GardenKoi = Readonly<{
  root: Group;
  /** 1 コマ進めて、絵に反映する。引数は `stepKoi` と同じ */
  update: (dt: number, near: boolean, still: boolean) => KoiDemand;
}>;

function createFishMeshes(toolkit: InkToolkit): readonly KoiMesh[] {
  const geometry = new PlaneGeometry(0.62, 1, 4, 14).rotateX(-Math.PI / 2).rotateY(Math.PI);
  return INK_KOI_COLORS.map(([base, patch], i) => {
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        ...toolkit.uniforms,
        uA: { value: createInkColor(base) },
        uB: { value: createInkColor(patch) },
        uS: { value: i * 0.31 },
        uW: { value: 0 },
      },
      vertexShader: FISH_VERTEX_SHADER,
      fragmentShader: FISH_FRAGMENT_SHADER,
    });
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 1.2;
    return mesh;
  });
}

function createRingMeshes(toolkit: InkToolkit, count: number): readonly KoiMesh[] {
  const geometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  return Array.from({ length: count }, () => {
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...toolkit.uniforms,
        uAge: { value: 0 },
        uSand: { value: 0 },
        uArea: { value: new Vector4() },
      },
      vertexShader: RING_VERTEX_SHADER,
      fragmentShader: RING_FRAGMENT_SHADER,
    });
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 1.4;
    mesh.visible = false;
    return mesh;
  });
}

const setUniform = (mesh: KoiMesh, name: string, value: number): void => {
  const uniform = mesh.material.uniforms[name];
  if (uniform) uniform.value = value;
};

function syncMeshes(
  state: KoiState,
  fishMeshes: readonly KoiMesh[],
  ringMeshes: readonly KoiMesh[],
  near: boolean,
): void {
  for (const [i, mesh] of fishMeshes.entries()) {
    const fish = state.fish[i];
    mesh.visible = near && fish !== undefined;
    if (!fish) continue;
    mesh.position.set(fish.x, 0.022 + i * 0.0008, fish.z);
    mesh.rotation.y = fish.heading;
    mesh.scale.setScalar(fish.size);
    setUniform(mesh, "uW", fish.phase * 1.6);
  }
  for (const [i, mesh] of ringMeshes.entries()) {
    const ring = state.rings[i];
    mesh.visible = Boolean(ring);
    if (!ring) continue;
    const sand = ring.spot === "sand";
    mesh.position.set(ring.x, sand ? 0.02 : 0.035, ring.z);
    mesh.scale.setScalar(sand ? 1 : 1.3);
    const area: unknown = mesh.material.uniforms["uArea"]?.value;
    if (area instanceof Vector4) {
      const { x, z, rx, rz } = sand ? SCROLL_SAND : SCROLL_POND;
      const inset = sand ? 0.98 : 1;
      area.set(x, z, rx * inset, rz * inset);
    }
    setUniform(mesh, "uSand", sand ? 1 : 0);
    setUniform(mesh, "uAge", ring.age);
  }
}

/**
 * 池の鯉と、波紋と砂の輪を組み立て、画面を押す操作とマウスのカーソルをつなぐ。
 * 材質と形は、`root` を足した場面を解放するときに、一緒に解放する。
 * @param toolkit 墨の材質ツールキット
 * @param context 庭の canvas と、今の姿勢
 * @returns 場面に足すグループと、コマを進める関数
 * @example
 * ```ts
 * const koi = createGardenKoi(toolkit, { canvas, surface, signal, pose: () => currentPose, onTouch: loop.kick });
 * scene.add(koi.root);
 * ```
 */
export function createGardenKoi(toolkit: InkToolkit, context: KoiContext): GardenKoi {
  const { canvas, surface, signal, pose, onTouch } = context;
  let state = initialKoiState();
  const root = new Group();
  const fishMeshes = createFishMeshes(toolkit);
  const ringMeshes = createRingMeshes(toolkit, state.rings.length);
  root.add(...fishMeshes, ...ringMeshes);

  const isBlocked = (target: EventTarget | null): boolean =>
    target instanceof Element && target.closest(BLOCKING_SELECTOR) !== null;
  const isPopoverOpen = (): boolean => document.querySelector(":popover-open") !== null;

  /** 画面の位置が押せる池か砂の上なら、その地面の点を返す */
  const targetOf = (
    target: EventTarget | null,
    x: number,
    y: number,
  ): Readonly<{ x: number; z: number }> | null => {
    if (isPopoverOpen() || isBlocked(target)) return null;
    const box = canvas.getBoundingClientRect();
    return pressedPoint(pose(), box, { x: x - box.left, y: y - box.top });
  };

  let press: (PressStart & Readonly<{ pointerId: number }>) | null = null;
  const dropPress = (): void => {
    press = null;
  };
  // constraint: popover の面の外を押すと、pointerup で閉じて click はその後に届くので、閉じる前の pointerdown の capture で覚える
  addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary) return;
      const { button, clientX: x, clientY: y, pointerId, pointerType, target } = event;
      press =
        button === 0
          ? {
              x,
              y,
              pointerId,
              pointerType,
              popoverOpen: isPopoverOpen(),
              blocked: isBlocked(target),
            }
          : null;
    },
    { signal, capture: true, passive: true },
  );
  // constraint: タッチの click は pointerup と別のタスクで届くことがあるので、pointerup では距離だけを調べて、始点を残す
  const dropMovedPress = (event: PointerEvent): void => {
    if (press?.pointerId !== event.pointerId) return;
    if (exceedsSlop(press, { x: event.clientX, y: event.clientY })) dropPress();
  };
  addEventListener("pointermove", dropMovedPress, { signal, capture: true, passive: true });
  addEventListener("pointerup", dropMovedPress, { signal, capture: true, passive: true });
  addEventListener(
    "pointercancel",
    (event) => {
      if (press?.pointerId === event.pointerId) dropPress();
    },
    { signal, capture: true },
  );
  addEventListener("contextmenu", dropPress, { signal, capture: true });
  // constraint: capture を付けると要素の blur も受けて、フォーカスのある要素がある状態で押した直後に始点が消える
  addEventListener("blur", dropPress, { signal });
  // constraint: iOS の Safari は、押した要素の祖先の要素に click の待ち受けが無いと click を作らないので、window には付けない
  surface.addEventListener(
    "click",
    (event) => {
      const accepted = acceptsPress(press, { x: event.clientX, y: event.clientY });
      dropPress();
      const point = accepted ? targetOf(event.target, event.clientX, event.clientY) : null;
      const next = point && touchKoi(state, point.x, point.z);
      if (!next) return;
      state = next;
      onTouch();
    },
    { signal },
  );

  const page = document.documentElement;
  let mouse: Readonly<{ x: number; y: number }> | null = null;
  addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "mouse") mouse = { x: event.clientX, y: event.clientY };
    },
    { signal, passive: true },
  );
  const setCursor = (cursor: "pointer" | ""): void => {
    if (page.style.cursor !== cursor) page.style.cursor = cursor;
  };
  const cursorAt = (): "pointer" | "" => {
    if (!mouse || !pose()) return "";
    const element = document.elementFromPoint(mouse.x, mouse.y);
    return element && targetOf(element, mouse.x, mouse.y) ? "pointer" : "";
  };
  signal.addEventListener("abort", () => setCursor(""), { once: true });

  return {
    root,
    update(dt, near, still) {
      const step = stepKoi(state, dt, near, still);
      state = step.state;
      // constraint: スクロール、カメラの移動、popover の開閉はマウスの移動を起こさずに下の物を変えるので、毎コマ調べる
      setCursor(cursorAt());
      syncMeshes(state, fishMeshes, ringMeshes, near);
      return step.demand;
    },
  };
}
