import {
  BoxGeometry,
  BufferGeometry,
  ColorManagement,
  CylinderGeometry,
  Group,
  LinearSRGBColorSpace,
  Material,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
} from "three";
import { isSeason, isTimeOfDay, type Season, type TimeOfDay } from "../../domain/season";
import { present } from "../../shared/lib/present.logic";
import { rng } from "../../shared/lib/rng";
import { SETTINGS_CHANGE } from "../../shared/site-settings/settings";
import { createFrameLoop } from "./frame-loop.adapter";
import { pixelRatio } from "./garden-camera.logic";
import { createRenderer, releaseRenderer } from "./garden-renderer.adapter";
import { createRockGeometry, createTubeGeometry } from "./ink-geometry.adapter";
import { TAU, type Point3 } from "./ink-geometry.logic";
import { INK_ATLAS_TILES, type InkAtlasTile, type LeafInstance } from "./ink-leaves.adapter";
import { createInkColor, createInkToolkit, type InkToolkit } from "./ink-materials.adapter";
import { createStrokeBuilder } from "./ink-strokes.logic";
import { INK_SEASON_PALETTES, INK_TIME_PALETTES, mixSrgbHex } from "./scene-colors.logic";

const TRUNK_POINTS: readonly Point3[] = [
  [0, -0.08, 0],
  [0.12, 0.72, 0],
  [-0.14, 1.5, 0.08],
  [0.32, 2.28, 0],
  [0.86, 2.86, -0.08],
];

const BRANCH_PADS: readonly (readonly [number, number, number, number])[] = [
  [0.54, 1.15, 0.22, 0.88],
  [0.68, -0.88, 0.1, 0.74],
  [0.82, 1.48, -0.18, 0.94],
  [0.98, 0.95, 0.14, 0.78],
];

const SEASON_LEAF_TILES: Readonly<Record<Season, readonly [InkAtlasTile, InkAtlasTile] | null>> = {
  spring: [INK_ATLAS_TILES.sakura0, INK_ATLAS_TILES.sakura1],
  summer: [INK_ATLAS_TILES.green0, INK_ATLAS_TILES.green1],
  autumn: [INK_ATLAS_TILES.momiji0, INK_ATLAS_TILES.momiji1],
  winter: null,
};

const PINE_TILES: readonly [InkAtlasTile, InkAtlasTile, InkAtlasTile] = [
  INK_ATLAS_TILES.fan0,
  INK_ATLAS_TILES.fan1,
  INK_ATLAS_TILES.fan2,
];

function applyTimeAndSeason(toolkit: InkToolkit, time: TimeOfDay, season: Season): void {
  const palette = INK_TIME_PALETTES[time];
  const u = toolkit.uniforms;
  u.uPaper.value.copy(createInkColor(palette.paper));
  u.uInk.value.copy(createInkColor(palette.ink));
  u.uMist.value.copy(createInkColor(palette.mist));
  u.uWhite.value.copy(createInkColor(palette.white));
  u.uGlow.value.copy(createInkColor(palette.glow));
  u.uGlowA.value = palette.glowAlpha;
  u.uSun.value.set(palette.sun[0], palette.sun[1], palette.sun[2]).normalize();
  u.uSnow.value = season === "winter" ? 1 : 0;
  u.uDark.value = palette.dark;
}

function buildShowcaseScene(toolkit: InkToolkit, time: TimeOfDay, season: Season): Scene {
  const palette = INK_TIME_PALETTES[time];
  const seasonPalette = INK_SEASON_PALETTES[season];
  const night = time === "night";
  const winter = season === "winter";
  const dim = (hex: string, ratio = 0.42): string =>
    night ? mixSrgbHex(hex, palette.mist, ratio) : hex;

  const scene = new Scene();
  scene.background = createInkColor(palette.paper);

  const groundMat = toolkit.createSolidMaterial({ tone: 0.05, snow: 0.45 });
  const groundGeo = new PlaneGeometry(24, 18);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new Mesh(groundGeo, groundMat);
  ground.position.set(0, 0, -1);
  ground.renderOrder = -1;
  scene.add(ground);

  const stoneMat = toolkit.createSolidMaterial({ tone: 0.7, cun: 0.95, foot: 0.35, snow: 1 });
  const mainRock = toolkit.createInkedMesh(
    createRockGeometry(4, [0.76, 0.56, 0.6], { detail: 5, cuts: 10 }),
    stoneMat,
    { width: 0.036, alpha: 0.95, dry: 0.5 },
  );
  mainRock.position.set(-2.05, 0.35, 0.35);
  mainRock.rotation.y = 0.7;
  scene.add(mainRock);

  const subRock = toolkit.createInkedMesh(
    createRockGeometry(9, [0.36, 0.25, 0.3], { detail: 4, cuts: 9 }),
    stoneMat,
    { width: 0.024, alpha: 0.92, dry: 0.55 },
  );
  subRock.position.set(-2.9, 0.15, 0.62);
  subRock.rotation.y = 2.1;
  scene.add(subRock);

  const groundStrokes = createStrokeBuilder(41);
  for (let r = 0; r < 3; r++) {
    groundStrokes.ring(-2.25, 0.015, 0.5, 1.15 + r * 0.26, 0.72 + r * 0.18, {
      startAngle: 0.15,
      sweepAngle: Math.PI * 1.15,
      width: 0.022,
      alpha: 0.45,
      dry: 0.85,
    });
  }
  scene.add(toolkit.createStrokeMesh(groundStrokes.build(), [0, 0, 0], 1));

  const barkMat = toolkit.createSolidMaterial({ tone: 0.9, grain: 0.7, snow: 0.7, useUv: true });
  const treeGroup = new Group();
  const { geometry: trunkGeo, curve: trunkCurve } = createTubeGeometry(TRUNK_POINTS, 0.15, 0.06, {
    segments: 24,
    radialSegments: 9,
    seed: 7,
  });
  treeGroup.add(
    toolkit.createInkedMesh(trunkGeo, barkMat, { width: 0.026, alpha: 0.95, dry: 0.5 }),
  );

  const treeStrokes = createStrokeBuilder(13);
  const rand = rng(17);
  const washLeaves: LeafInstance[] = [];
  const crownLeaves: LeafInstance[] = [];
  const seasonalTiles = SEASON_LEAF_TILES[season];

  for (const [u, dx, oz, size] of BRANCH_PADS) {
    const start = trunkCurve.getPoint(u);
    const tip = new Vector3(start.x + dx, start.y + 0.16, start.z + oz);
    const mid = new Vector3((start.x + tip.x) / 2, start.y + 0.25, (start.z + tip.z) / 2);
    const branchPts: readonly Point3[] = [
      [start.x, start.y, start.z],
      [mid.x, mid.y, mid.z],
      [tip.x, tip.y, tip.z],
    ];
    const branch = createTubeGeometry(branchPts, 0.05, 0.018, {
      segments: 9,
      radialSegments: 6,
      seed: Math.round(u * 100),
    });
    treeGroup.add(new Mesh(branch.geometry, barkMat));
    treeStrokes.add(branchPts, {
      width: 0.095,
      alpha: 0.9,
      dry: 0.55,
      taperIn: 0.04,
      taperOut: 0.4,
    });

    for (let k = 0; k < 4; k++) {
      const p = branch.curve.getPoint(0.3 + 0.2 * k);
      const angle = rand() * TAU;
      const len = (0.26 + rand() * 0.32) * size;
      treeStrokes.add(
        [
          [p.x, p.y, p.z],
          [p.x + Math.cos(angle) * len * 0.5, p.y + 0.12, p.z + Math.sin(angle) * len * 0.5],
          [p.x + Math.cos(angle) * len, p.y + 0.16 + rand() * 0.18, p.z + Math.sin(angle) * len],
        ],
        { width: 0.032, alpha: 0.85, dry: 0.5, taperOut: 0.6, segments: 6 },
      );
    }

    if (seasonalTiles !== null && seasonPalette.leaf.length > 0) {
      for (let k = 0; k < 4; k++) {
        const angle = rand() * TAU;
        const dist = Math.sqrt(rand()) * size * 0.5;
        const baseColor = present(
          seasonPalette.leaf[Math.floor(rand() * seasonPalette.leaf.length)],
        );
        washLeaves.push({
          position: [
            tip.x + Math.cos(angle) * dist,
            tip.y + (rand() - 0.3) * 0.45 * size,
            tip.z + Math.sin(angle) * dist,
          ],
          size: size * (0.85 + rand() * 0.45),
          rotation: rand() * 6,
          tile: INK_ATLAS_TILES.wash,
          color: dim(mixSrgbHex(baseColor, palette.paper, 0.2)),
          alpha: 0.42,
          sway: 0.3,
        });
      }
      for (let k = 0; k < 24; k++) {
        const angle = rand() * TAU;
        const dist = Math.cbrt(rand());
        const y = (rand() * 2 - 1) * Math.sqrt(1 - dist * dist * 0.8) * 0.46;
        const baseColor = present(
          seasonPalette.leaf[Math.floor(rand() * seasonPalette.leaf.length)],
        );
        crownLeaves.push({
          position: [
            tip.x + Math.cos(angle) * dist * size * 0.78,
            tip.y + (y + 0.12) * size,
            tip.z + Math.sin(angle) * dist * size * 0.7,
          ],
          size: size * (0.36 + rand() * 0.2),
          rotation: (rand() - 0.5) * 1.5,
          tile: seasonalTiles[k % 2 === 0 ? 0 : 1],
          color:
            k % 9 === 0
              ? mixSrgbHex(present(seasonPalette.leaf[0]), palette.ink, 0.42)
              : mixSrgbHex(dim(baseColor), palette.ink, 0.04 + Math.max(0, -y) * 0.5),
          alpha: 0.95,
          sway: 1,
        });
      }
    } else {
      for (let k = 0; k < 5; k++) {
        const angle = rand() * TAU;
        const dist = Math.sqrt(rand()) * size * 0.5;
        washLeaves.push({
          position: [
            tip.x + Math.cos(angle) * dist,
            tip.y + (rand() * 0.22 - 0.02) * size,
            tip.z + Math.sin(angle) * dist,
          ],
          size: size * (0.75 + rand() * 0.4),
          rotation: rand() * 6,
          tile: INK_ATLAS_TILES.wash,
          color: dim(mixSrgbHex(seasonPalette.pine, palette.ink, 0.25), 0.25),
          alpha: 0.5,
          sway: 0.3,
        });
      }
      for (let k = 0; k < 26; k++) {
        const angle = rand() * TAU;
        const dist = Math.sqrt(rand());
        const h = (1 - dist * dist) * 0.26 + rand() * 0.07 - 0.04;
        crownLeaves.push({
          position: [
            tip.x + Math.cos(angle) * dist * size * 0.72,
            tip.y + h * size,
            tip.z + Math.sin(angle) * dist * size * 0.6,
          ],
          size: size * (0.4 + rand() * 0.17),
          rotation: (rand() - 0.5) * 0.7 - Math.cos(angle) * dist * 0.25,
          tile: present(PINE_TILES[k % 3]),
          color: mixSrgbHex(
            dim(seasonPalette.pine, 0.15),
            palette.ink,
            0.3 + (0.3 - h) * 1.5 + rand() * 0.15,
          ),
          alpha: 0.92,
          sway: 0.5,
        });
      }
      treeStrokes.add(
        [
          [start.x, start.y + 0.06, start.z],
          [mid.x, mid.y + 0.06, mid.z],
          [tip.x, tip.y + 0.04, tip.z],
        ],
        { width: 0.07, alpha: 0.95, dry: 0.4, color: palette.white },
      );
    }
  }

  treeGroup.add(toolkit.createStrokeMesh(treeStrokes.build()));
  if (washLeaves.length > 0) treeGroup.add(toolkit.createLeafMesh(washLeaves, { renderOrder: 3 }));
  if (crownLeaves.length > 0) {
    const crownMesh = toolkit.createLeafMesh(crownLeaves, { renderOrder: 3 });
    crownMesh.position.y = 0.001;
    treeGroup.add(crownMesh);
  }
  treeGroup.position.set(-0.15, 0, -0.35);
  scene.add(treeGroup);

  const tufts: LeafInstance[] = [];
  for (let k = 0; k < 12; k++) {
    const angle = rand() * TAU;
    const dist = 0.35 + rand() * 1.1;
    tufts.push({
      position: [-0.15 + Math.cos(angle) * dist, 0.13, -0.35 + Math.sin(angle) * dist],
      size: 0.28 + rand() * 0.16,
      rotation: (rand() - 0.5) * 0.2,
      tile: INK_ATLAS_TILES.grass,
      color: mixSrgbHex(dim(seasonPalette.moss), palette.ink, 0.55),
      alpha: winter ? 0.4 : 0.82,
      facing: 1,
    });
  }
  scene.add(toolkit.createLeafMesh(tufts, { renderOrder: 3 }));

  const woodMat = toolkit.createSolidMaterial({ tone: 1.02, grain: 0.4, snow: 0 });
  const woodAcrossMat = toolkit.createSolidMaterial({
    tone: 1.02,
    grain: 0.35,
    across: true,
    snow: 0.6,
  });
  const pillarGroup = new Group();
  const postMesh = toolkit.createInkedMesh(new CylinderGeometry(0.14, 0.15, 2.55, 18, 6), woodMat, {
    width: 0.014,
    alpha: 0.95,
    dry: 0.5,
  });
  postMesh.position.set(0, 1.275, 0);
  pillarGroup.add(postMesh);

  const beamMesh = toolkit.createInkedMesh(new BoxGeometry(1.1, 0.18, 0.22), woodAcrossMat, {
    width: 0.014,
    alpha: 0.92,
    dry: 0.5,
  });
  beamMesh.position.set(0, 2.48, 0);
  pillarGroup.add(beamMesh);

  const pillarStrokes = createStrokeBuilder(3);
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * 0.065;
    pillarStrokes.add(
      [
        [x, 2.45, 0.155],
        [x + 0.005, 1.25, 0.16],
        [x, 0.04 + k * 0.05, 0.16],
      ],
      { width: 0.042, alpha: 0.62, dry: 0.95, taperOut: 0.3 },
    );
  }
  pillarStrokes.add(
    [
      [-0.58, 2.57, 0.12],
      [0, 2.58, 0.12],
      [0.58, 2.57, 0.12],
    ],
    { width: 0.04, alpha: 0.92, dry: 0.55 },
  );
  pillarStrokes.add(
    [
      [-0.56, 2.39, 0.12],
      [0, 2.395, 0.12],
      [0.56, 2.39, 0.12],
    ],
    { width: 0.03, alpha: 0.88, dry: 0.55 },
  );
  pillarGroup.add(toolkit.createStrokeMesh(pillarStrokes.build()));
  pillarGroup.position.set(2.15, 0, 0.15);
  scene.add(pillarGroup);

  return scene;
}

function disposeScene(scene: Scene): void {
  const disposables = new Set<{ dispose(): void }>();
  scene.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    const geometry: unknown = obj.geometry;
    const material: unknown = obj.material;
    if (geometry instanceof BufferGeometry) disposables.add(geometry);
    if (material instanceof Material) disposables.add(material);
  });
  for (const item of disposables) item.dispose();
}

const root = document.documentElement;
const wiring = new AbortController();

function leave(): void {
  wiring.abort();
  root.classList.remove("stage-on", "intro", "enter", "scene-ready", "garden-ready", "no-anim");
}

function startScrollShowcase(
  stage: HTMLElement,
  season: Season,
  time: TimeOfDay,
  onBroken: () => void,
): { pause: (paused: boolean) => void; stop: () => void } | null {
  const canvas = stage.querySelector("canvas");
  if (!canvas) return null;
  ColorManagement.enabled = false;
  const renderer = createRenderer(canvas);
  if (!renderer) return null;
  renderer.outputColorSpace = LinearSRGBColorSpace;

  let stopped = false;
  let paused = root.dataset["motion"] === "off";
  let last = 0;
  let simSec = 0;
  const listeners = new AbortController();
  let toolkit: InkToolkit | null = null;
  let scene: Scene | null = null;

  let runFrame: (now: number) => void = () => {};
  const loop = createFrameLoop(
    (now) => runFrame(now),
    () => stopped,
  );

  const cleanup = (): void => {
    stopped = true;
    loop.cancel();
    listeners.abort();
    if (scene) disposeScene(scene);
    toolkit?.dispose();
    releaseRenderer(renderer);
  };

  const broken = (err: unknown): void => {
    if (stopped) return;
    console.error(err);
    cleanup();
    onBroken();
  };

  try {
    toolkit = createInkToolkit();
    applyTimeAndSeason(toolkit, time, season);
    scene = buildShowcaseScene(toolkit, time, season);

    const camera = new PerspectiveCamera(46, 1, 0.05, 100);
    camera.position.set(0, 1.75, 6.8);
    camera.lookAt(0, 1.32, 0);

    const resize = (): void => {
      const width = stage.clientWidth || innerWidth;
      const height = stage.clientHeight || innerHeight;
      const portrait = width < height;
      const fov = portrait ? 62 : 46;
      renderer.setPixelRatio(pixelRatio(devicePixelRatio, portrait));
      renderer.setSize(width, height, false);
      camera.fov = fov;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (toolkit) {
        toolkit.uniforms.uPx.value = (2 * Math.tan((fov * Math.PI) / 360)) / height;
      }
      loop.kick();
    };

    const draw = (now: number): void => {
      if (!toolkit || !scene) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      if (!paused) simSec += dt;
      toolkit.uniforms.uTime.value = simSec;
      renderer.render(scene, camera);
      if (!paused) loop.kick();
      else last = 0;
    };

    runFrame = (now) => {
      try {
        draw(now);
      } catch (err) {
        broken(err);
      }
    };

    const on = { signal: listeners.signal };
    addEventListener("resize", resize, on);
    canvas.addEventListener("webglcontextlost", () => broken("WebGL のコンテキストを失った"), on);
    resize();
    loop.cancel();
    draw(performance.now());

    return {
      pause(nextPaused) {
        paused = nextPaused;
        loop.kick();
      },
      stop: cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

function boot(): void {
  if (!root.classList.contains("stage-on")) return;
  if (root.dataset["garden"] === "off") {
    leave();
    return;
  }
  const stage = document.querySelector<HTMLElement>("[data-garden-stage]");
  const season = root.dataset["season"];
  const time = root.dataset["time"];
  if (!isSeason(season) || !isTimeOfDay(time)) {
    console.warn("data-season か data-time の値が、季節と時間帯でない", { season, time });
    leave();
    return;
  }
  let showcase: ReturnType<typeof startScrollShowcase> = null;
  try {
    if (stage !== null) showcase = startScrollShowcase(stage, season, time, leave);
  } catch (err) {
    console.error(err);
  }
  if (!showcase) {
    leave();
    return;
  }
  root.classList.add("scene-ready", "garden-ready");
  performance.mark("garden-scene-ready");
  root.addEventListener(
    SETTINGS_CHANGE,
    (event) => {
      const change = event.detail;
      if (!("on" in change)) return;
      if (change.name === "motion") {
        showcase.pause(!change.on);
        return;
      }
      if (change.on) return;
      try {
        showcase.stop();
      } catch (err) {
        console.error(err);
      } finally {
        leave();
      }
    },
    { signal: wiring.signal },
  );
}

if (document.readyState === "complete") boot();
else addEventListener("load", boot, { once: true });
