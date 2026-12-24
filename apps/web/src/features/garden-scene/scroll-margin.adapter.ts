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
import { createInkColor, type InkToolkit } from "./ink-materials.adapter";
import { MAX_MARGINS, marginBoxes, splitBox, type Box } from "./scroll-margin.logic";

const MARGIN_VERTEX_SHADER = `varying vec2 vP; void main(){ vP = vec2(position.x, -position.y) * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// constraint: uR の長さと繰り返しの回数は、MAX_MARGINS と同じにする
const MARGIN_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D uN; uniform vec4 uR[8]; uniform vec3 uC; uniform float uF; uniform vec2 uS; varying vec2 vP;
void main() {
  vec2 p = vP * uS; float a = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 r = uR[i]; if (r.z < 0.0) continue;
    vec2 c = r.xy + r.zw * 0.5, q = p - c, d = max(abs(q) - r.zw * 0.5, 0.0);
    float n = texture2D(uN, q * vec2(0.00055, 0.0016) + float(i) * 0.37).r, m = texture2D(uN, q * vec2(0.0024, 0.0052) + 0.2).r, g = texture2D(uN, q * 0.004).g;
    float l = length(d * vec2(0.6, 0.95)) / uF;
    l += (n - 0.5) * 2.3 * smoothstep(0.02, 0.4, l) + (m - 0.5) * 0.7 * smoothstep(0.02, 0.3, l) + (g - 0.5) * 0.25 * smoothstep(0.05, 0.3, l);
    a = max(a, 0.955 * (1.0 - smoothstep(0.1, 1.0, l)));
  }
  gl_FragColor = vec4(uC, a);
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
 * 文字の後ろに、紙の色のにじみを描く。
 * @param color - にじみの色
 */
export function createScrollMargin(toolkit: InkToolkit, color: string) {
  const rects = Array.from({ length: MAX_MARGINS }, () => new Vector4(0, 0, -1, -1));
  const uniforms = {
    uN: toolkit.uniforms.uN,
    uR: { value: rects },
    uC: { value: createInkColor(color) },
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
    draw(renderer: WebGLRenderer, width: number, height: number, wide: boolean): void {
      const elements = [...document.querySelectorAll("[data-garden-margin]")];
      const boxes = marginBoxes(elements.flatMap(boxesOf), height);
      rects.forEach((rect, i) => {
        const box = boxes[i];
        if (box) rect.set(box.left, box.top, box.width, box.height);
        else rect.set(0, 0, -1, -1);
      });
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
