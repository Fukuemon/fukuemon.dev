import {
  Camera,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
  type WebGLRenderer,
} from "three";
import { createInkColor, type InkToolkit } from "./ink/ink-materials.adapter";
import { MAX_MARGINS, marginBoxes, splitBox, type Box } from "./scroll-margin.logic";

const MARGIN_VERTEX_SHADER = `varying vec2 vP; void main(){ vP = vec2(position.x, -position.y) * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// constraint: uR の長さと繰り返しの回数は、MAX_MARGINS と同じにする
const MARGIN_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D uN; uniform vec4 uR[8]; uniform vec3 uC, uM; uniform float uA, uV, uF, uTime; uniform vec2 uS; varying vec2 vP;
void main() {
  vec2 p = vP * uS; float a = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 r = uR[i]; if (r.z < 0.0) continue;
    vec2 c = r.xy + r.zw * 0.5, q = p - c, d = max(abs(q) - r.zw * 0.5, 0.0);
    float n = texture2D(uN, q * vec2(0.00055, 0.0016) + float(i) * 0.37).r, m = texture2D(uN, q * vec2(0.0024, 0.0052) + 0.2).r, g = texture2D(uN, q * 0.004).g;
    float l = length(d * vec2(0.6, 0.95)) / uF;
    l += (n - 0.5) * 2.3 * smoothstep(0.02, 0.4, l) + (m - 0.5) * 0.7 * smoothstep(0.02, 0.3, l) + (g - 0.5) * 0.25 * smoothstep(0.05, 0.3, l);
    a = max(a, uA * 0.955 * (1.0 - smoothstep(0.1, 1.0, l)));
  }
  float s = texture2D(uN, vec2(vP.x * 0.35 + uTime * 0.02, vP.y * 1.3)).r, t = texture2D(uN, vec2(vP.x * 0.9 - uTime * 0.03, vP.y * 2.6)).r;
  float v = uV * smoothstep(0.25, 0.75, s * 0.7 + t * 0.4);
  float o = a + v * (1.0 - a);
  gl_FragColor = vec4(mix(uM, uC, a / max(o, 1e-4)), o);
}`;

const boxOf = (element: Element): Box => element.getBoundingClientRect();

/** 要素の範囲を返す。庭が見える間（`data-garden-gap` の下の余白）があれば、そこで分ける */
function boxesOf(element: Element): Box[] {
  const gaps: [number, number][] = [];
  for (const item of element.querySelectorAll("[data-garden-gap]")) {
    const next = item.nextElementSibling;
    if (!next) continue;
    // limit: 間の大きさは下の余白で読むので、間の無い画面の幅では分けない
    const end = next.getBoundingClientRect().top;
    const start = end - Number.parseFloat(getComputedStyle(item).marginBlockEnd);
    if (start < end) gaps.push([start, end]);
  }
  const { left, top, width, height } = boxOf(element);
  return splitBox({ left, top, width, height }, gaps);
}

/**
 * 文字の後ろに、紙の色のにじみを描く。場所を移る間は、霞も重ねる。
 * @param toolkit 墨の材質ツールキット
 * @param color にじみの色
 * @param mist 場所を移る間に重ねる霞の色
 * @returns 余白の描画と破棄を行うオブジェクト
 * @example
 * ```ts
 * const margin = createScrollMargin(toolkit, "#fbfaf4", "#f8f6ef");
 * ```
 */
export function createScrollMargin(toolkit: InkToolkit, color: string, mist: string) {
  const rects = Array.from({ length: MAX_MARGINS }, () => new Vector4(0, 0, -1, -1));
  const uniforms = {
    uN: toolkit.uniforms.uN,
    uTime: toolkit.uniforms.uTime,
    uR: { value: rects },
    uC: { value: createInkColor(color) },
    uM: { value: createInkColor(mist) },
    uA: { value: 1 },
    uV: { value: 0 },
    uF: { value: 150 },
    uS: { value: new Vector2(1, 1) },
  };
  const material = new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: MARGIN_VERTEX_SHADER,
    fragmentShader: MARGIN_FRAGMENT_SHADER,
  });
  const geometry = new PlaneGeometry(2, 2);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  const camera = new Camera();
  return {
    /** `data-garden-margin` の付いた要素の後ろに描く。にじみの幅は、広い画面かどうかで変える */
    draw(
      renderer: WebGLRenderer,
      width: number,
      height: number,
      wide: boolean,
      alpha = 1,
      veil = 0,
    ): void {
      const elements = [...document.querySelectorAll("[data-garden-margin]")];
      const boxes = marginBoxes(elements.flatMap(boxesOf), height);
      rects.forEach((rect, i) => {
        const box = boxes[i];
        if (box) rect.set(box.left, box.top, box.width, box.height);
        else rect.set(0, 0, -1, -1);
      });
      uniforms.uA.value = alpha;
      uniforms.uV.value = veil;
      uniforms.uS.value.set(width, height);
      uniforms.uF.value = wide ? 150 : 74;
      renderer.render(scene, camera);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
