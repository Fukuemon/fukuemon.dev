// 庭の地形を組み立てる。空、日と月、山並みの遠景、白砂と苔の地面、地面の外の平地。
import { Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry } from "three";
import { CAM0, DESIGN, FAR_Z, GATE_Z, MOUNTAINS, ridgeY } from "../../domain/layout";
import { rng } from "../../shared/lib/rng";
import { CLEAR, type ScenePalette } from "./scene-colors";
import { canvasTexture } from "./scene-parts";

/** 空。上端から地平へ、空の色から霞の色へ移るグラデーションの板 */
export function sky(C: ScenePalette): Mesh {
  const stops: readonly (readonly [number, string])[] = [
    [0, C.skyTop],
    [0.7, C.sky],
    [1, C.mist],
  ];
  const map = canvasTexture(4, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    for (const [at, color] of stops) gr.addColorStop(at, color);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  const m = new Mesh(new PlaneGeometry(320, 110), new MeshBasicMaterial({ fog: false, map }));
  m.position.set(0, 30, -100);
  return m;
}

/** 日か月を、外へ薄れる光の輪と一緒に描く */
function drawOrb(g: CanvasRenderingContext2D, o: NonNullable<ScenePalette["orb"]>): void {
  const glow = g.createRadialGradient(o.x, o.y, o.r * 0.9, o.x, o.y, o.r * 4);
  glow.addColorStop(0, o.color);
  glow.addColorStop(1, CLEAR);
  g.globalAlpha = o.glow * 0.5;
  g.fillStyle = glow;
  g.fillRect(o.x - o.r * 4, o.y - o.r * 4, o.r * 8, o.r * 8);
  g.globalAlpha = 1;
  g.fillStyle = o.color;
  g.beginPath();
  g.arc(o.x, o.y, o.r, 0, Math.PI * 2);
  g.fill();
}

/** 山並みを、稜線から裾へ薄れる色で塗る。手前の山並みほど濃い */
function drawMountains(g: CanvasRenderingContext2D, color: string): void {
  MOUNTAINS.forEach((m, i) => {
    const fade = g.createLinearGradient(0, m.base - 200, 0, m.base + 30);
    fade.addColorStop(0, color);
    fade.addColorStop(1, CLEAR);
    g.globalAlpha = i ? 0.4 : 0.62;
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(m.x0, m.base + 30);
    for (let x = m.x0; x <= m.x1; x += 8) g.lineTo(x, ridgeY(m, x));
    g.lineTo(m.x1, m.base + 30);
    g.fill();
  });
}

/** 遠景の板。墨の絵の山並みと同じ式で描き、最初のカメラから同じ位置に見える大きさにする */
export function farRange(C: ScenePalette): Mesh {
  const farD = CAM0.pos[2] - FAR_Z;
  const unit = (farD * Math.tan((DESIGN.fov * Math.PI) / 360)) / (DESIGN.h / 2);
  const map = canvasTexture(2048, 1152, (g, w) => {
    g.scale(w / DESIGN.w, w / DESIGN.w);
    if (C.orb) drawOrb(g, C.orb);
    drawMountains(g, C.far);
  });
  const mat = new MeshBasicMaterial({ transparent: true, fog: false, depthWrite: false, map });
  const m = new Mesh(new PlaneGeometry(DESIGN.w * unit, DESIGN.h * unit), mat);
  m.position.set(CAM0.pos[0], CAM0.pos[1], FAR_Z);
  return m;
}

/** 苔の島。[中心 x, z, x の半径, z の半径]。木の根元の回りに置くので、木を動かしたら合わせて動かす */
const MOSS: readonly (readonly [number, number, number, number])[] = [
  [-6.9, -7.4, 2.7, 1.8],
  [2.2, -11.3, 2.6, 1.3],
  [-9.0, -11.2, 1.8, 1.1],
  [5.9, -1.2, 1.6, 1.0],
  [-3.3, -3.2, 1.5, 1.0],
  [6.1, -4.0, 1.3, 0.8],
];

/** 地面の広さ（m）。z は GZ0 から GZ0 + GZ まで */
const GX = 32;
const GZ = 30;
const GZ0 = -17;

/** 地面の m を、テクスチャの px に直す */
export interface GroundScale {
  readonly px: (x: number) => number;
  readonly pz: (z: number) => number;
  /** 1 m が何 px か */
  readonly sx: number;
  readonly sz: number;
}

/** 地面の m を、幅 W、高さ H（px）のテクスチャの px に直す。x は中央を 0、z は GZ0 を上端にする */
export function groundScale(W: number, H: number): GroundScale {
  return {
    px: (x) => ((x + GX / 2) / GX) * W,
    pz: (z) => ((z - GZ0) / GZ) * H,
    sx: W / GX,
    sz: H / GZ,
  };
}

interface GroundMap extends GroundScale {
  readonly g: CanvasRenderingContext2D;
}

/** 白砂に、門の内側の端から奥の塀まで、横に流れる砂紋を引く */
function drawRake({ g, px, pz }: GroundMap, C: ScenePalette): void {
  g.strokeStyle = C.rake;
  g.lineWidth = 2;
  g.globalAlpha = 0.55;
  for (let z = -12.6; z < GATE_Z - 0.4; z += 0.17) {
    g.beginPath();
    for (let x = -15; x <= 15; x += 0.5)
      g.lineTo(px(x), pz(z + Math.sin(x * 0.5 + z * 0.3) * 0.05));
    g.stroke();
  }
}

/** 苔の島を 1 つ描く。島の回りに砂紋を 3 重に巡らせ、苔の上に暗い点を散らす */
function drawMoss(
  { g, px, pz, sx, sz }: GroundMap,
  C: ScenePalette,
  [x, z, rx, rz]: (typeof MOSS)[number],
): void {
  for (let k = 3; k >= 1; k--) {
    g.strokeStyle = C.rake;
    g.fillStyle = C.sand;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(px(x), pz(z), (rx + k * 0.18) * sx, (rz + k * 0.18) * sz, 0, 0, Math.PI * 2);
    g.globalAlpha = 1;
    g.fill();
    g.globalAlpha = 0.6;
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = C.moss;
  g.beginPath();
  g.ellipse(px(x), pz(z), rx * sx, rz * sz, 0, 0, Math.PI * 2);
  g.fill();
  const r = rng(Math.round(x * 31 + z * 7) + 99);
  g.globalAlpha = 0.35;
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    g.fillStyle = r() < 0.5 ? C.mossSpeck : C.moss;
    g.beginPath();
    const cx = px(x + Math.cos(a) * d * rx * 0.95);
    const cz = pz(z + Math.sin(a) * d * rz * 0.95);
    g.ellipse(cx, cz, 4 + r() * 12, 3 + r() * 7, 0, 0, Math.PI * 2);
    g.fill();
  }
}

/** 白砂、砂紋、苔、門の外の土を 1 枚のテクスチャに描いた地面 */
export function ground(C: ScenePalette, anisotropy: number): Mesh {
  const draw = (g: CanvasRenderingContext2D, W: number, H: number) => {
    const map: GroundMap = { g, ...groundScale(W, H) };
    g.fillStyle = C.sand;
    g.fillRect(0, 0, W, H);
    drawRake(map, C);
    for (const island of MOSS) drawMoss(map, C, island);
    g.globalAlpha = 1;
    g.fillStyle = C.earth;
    g.fillRect(0, map.pz(GATE_Z + 0.15), W, H);
  };
  const texture = canvasTexture(2048, 2048, draw, true);
  texture.anisotropy = anisotropy;
  const m = new Mesh(new PlaneGeometry(GX, GZ), new MeshLambertMaterial({ map: texture }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0, GZ0 + GZ / 2);
  m.receiveShadow = true;
  return m;
}

/** 地面の外に広がる、砂の色の平地 */
export function plain(C: ScenePalette): Mesh {
  const m = new Mesh(new PlaneGeometry(260, 120), new MeshLambertMaterial({ color: C.sand }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, -0.02, -50);
  return m;
}
