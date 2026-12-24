import {
  BufferGeometry,
  ColorManagement,
  LinearSRGBColorSpace,
  Material,
  Mesh,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Texture,
} from "three";
import { isSeason, isTimeOfDay, type Season, type TimeOfDay } from "../../domain/season";
import { SETTINGS_CHANGE } from "../../shared/site-settings/settings";
import { createFrameLoop } from "./frame-loop.adapter";
import { pixelRatio } from "./garden-camera.logic";
import { createRenderer, releaseRenderer } from "./garden-renderer.adapter";
import { createInkColor, createInkToolkit, type InkToolkit } from "./ink-materials.adapter";
import { INK_TIME_PALETTES } from "./scene-colors.logic";
import {
  SCROLL_MOSS,
  advanceSimTime,
  parseScrollView,
  scrollCameraPose,
  type ScrollView,
} from "./scroll-garden-layout.logic";
import { createScrollFalling, createScrollPlants } from "./scroll-garden-plants.adapter";
import {
  createScrollBridge,
  createScrollGate,
  createScrollWalls,
  createStructureMaterials,
} from "./scroll-garden-structures.adapter";
import {
  createScrollGround,
  createScrollMist,
  createScrollPond,
  createScrollSky,
  createScrollStonesAndSand,
} from "./scroll-garden-terrain.adapter";

function applyBasePalette(toolkit: InkToolkit, time: TimeOfDay, season: Season): void {
  const palette = INK_TIME_PALETTES[time];
  const u = toolkit.uniforms;
  u.uPaper.value.copy(createInkColor(palette.paper));
  u.uInk.value.copy(createInkColor(palette.ink));
  u.uMist.value.copy(createInkColor(palette.mist));
  u.uWhite.value.copy(createInkColor(palette.white));
  u.uGlow.value.copy(createInkColor(palette.glow));
  u.uGlowA.value = palette.glowAlpha;
  u.uDark.value = palette.dark;
  u.uSun.value.set(palette.sun[0], palette.sun[1], palette.sun[2]).normalize();
  u.uSnow.value = season === "winter" ? 1 : 0;
}

function buildTerrainAndGateScene(toolkit: InkToolkit, time: TimeOfDay, season: Season): Scene {
  const scene = new Scene();
  scene.add(createScrollSky(toolkit, season, time));
  scene.add(createScrollMist(toolkit));
  scene.add(createScrollGround(toolkit, season, SCROLL_MOSS));
  scene.add(createScrollPlants(toolkit, season, time));

  const structureMaterials = createStructureMaterials(toolkit);
  const gate = createScrollGate(toolkit, structureMaterials);
  scene.add(gate.group);
  scene.add(createScrollWalls(toolkit, structureMaterials));

  const stonesAndSand = createScrollStonesAndSand(toolkit);
  scene.add(stonesAndSand.group);
  scene.add(createScrollPond(toolkit, stonesAndSand.stoneMat, time));
  scene.add(createScrollBridge(toolkit, structureMaterials));
  const falling = createScrollFalling(toolkit, season, time);
  if (falling) scene.add(falling);

  return scene;
}

function disposeScene(scene: Scene, toolkit: InkToolkit | null): void {
  const sharedTextures = new Set<unknown>(
    toolkit ? [toolkit.uniforms.uN.value, toolkit.uniforms.uAtlas.value] : [],
  );
  const disposables = new Set<{ dispose(): void }>();
  scene.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    const geometry: unknown = obj.geometry;
    const material: unknown = obj.material;
    if (geometry instanceof BufferGeometry) disposables.add(geometry);
    if (material instanceof ShaderMaterial) {
      for (const uniform of Object.values(material.uniforms)) {
        const value: unknown = uniform.value;
        if (!sharedTextures.has(value) && value instanceof Texture) {
          disposables.add(value);
        }
      }
    }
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

function startScrollGarden(
  stage: HTMLElement,
  season: Season,
  time: TimeOfDay,
  view: ScrollView,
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
  let simSec = 3;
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
    if (scene) disposeScene(scene, toolkit);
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
    applyBasePalette(toolkit, time, season);
    scene = buildTerrainAndGateScene(toolkit, time, season);

    const camera = new PerspectiveCamera(46, 1, 0.05, 420);

    const resize = (): void => {
      const width = stage.clientWidth || innerWidth;
      const height = stage.clientHeight || innerHeight;
      const portrait = width < height;
      const pose = scrollCameraPose(view, width, height);
      renderer.setPixelRatio(pixelRatio(devicePixelRatio, portrait));
      renderer.setSize(width, height, false);
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      camera.rotation.set(pose.pitch, pose.yaw, 0, "YXZ");
      camera.fov = pose.fov;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (toolkit) {
        toolkit.uniforms.uPx.value = (2 * Math.tan((pose.fov * Math.PI) / 360)) / height;
      }
      loop.kick();
    };

    const draw = (now: number): void => {
      if (!toolkit || !scene) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      simSec = advanceSimTime(simSec, dt, paused);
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
  const view = parseScrollView(location.search);
  let garden: ReturnType<typeof startScrollGarden> = null;
  try {
    if (stage !== null) garden = startScrollGarden(stage, season, time, view, leave);
  } catch (err) {
    console.error(err);
  }
  if (!garden) {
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
        garden.pause(!change.on);
        return;
      }
      if (change.on) return;
      try {
        garden.stop();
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
