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
import { INK_TIME_PALETTES, SCROLL_TEXT_COLORS } from "./scene-colors.logic";
import {
  followProgress,
  progressAt,
  scrollMarks,
  scrollPose,
  type ScrollPose,
} from "./scroll-camera.logic";
import { SCROLL_MOSS, advanceSimTime } from "./scroll-garden-layout.logic";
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
import { createScrollMargin } from "./scroll-margin.adapter";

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

/** 広い画面の条件。`paper.module.css` の新しい庭の狭い画面の `@media` を裏返したもの */
const WIDE_QUERY = "(width >= 48rem) and (height >= 480px)";

const root = document.documentElement;
const wiring = new AbortController();

function leave(): void {
  wiring.abort();
  root.classList.remove(
    "stage-on",
    "scroll-garden",
    "intro",
    "enter",
    "scene-ready",
    "garden-ready",
    "no-anim",
  );
}

/** 画面の中央に最も近い本文の段落を返す */
function readingElement(): Element | null {
  const middle = innerHeight / 2;
  const distance = (element: Element): number => {
    const { top, bottom } = element.getBoundingClientRect();
    return Math.max(0, top - middle, middle - bottom);
  };
  const paragraphs = [...document.querySelectorAll("main :is(h1, h2, h3, p, summary, li)")].filter(
    (element) => element.getClientRects().length > 0 && !element.querySelector("p, summary, li"),
  );
  return paragraphs.toSorted((a, b) => distance(a) - distance(b))[0] ?? null;
}

/** 読んでいた段落が同じ高さに残り、フォーカスも保つように、ふつうのページに戻す */
function leaveKeepingPlace(): void {
  const reading = readingElement();
  const before = reading?.getBoundingClientRect().top ?? 0;
  const focused = document.activeElement;
  leave();
  if (reading) scrollBy({ top: reading.getBoundingClientRect().top - before, behavior: "instant" });
  if (focused instanceof HTMLElement && focused !== document.activeElement) {
    focused.focus({ preventScroll: true });
  }
}

function startScrollGarden(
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
    const colors = SCROLL_TEXT_COLORS[time];
    root.style.setProperty("--scroll-text", colors.text);
    root.style.setProperty("--scroll-sub", colors.sub);
    const margin = createScrollMargin(toolkit, colors.margin);
    listeners.signal.addEventListener("abort", () => margin.dispose());
    renderer.autoClear = false;

    const sections = [...document.querySelectorAll<HTMLElement>("[data-garden-card]")];
    const colophon = document.querySelector("[data-garden-end]");
    const wideQuery = matchMedia(WIDE_QUERY);
    const size = { width: 1, height: 1, wide: false };
    let marks: ReturnType<typeof scrollMarks> = [];
    let progress: number | null = null;

    const measure = (): void => {
      marks = scrollMarks(
        sections.map((el) => {
          const { top, height } = el.getBoundingClientRect();
          return { top: top + scrollY, height };
        }),
        root.scrollHeight,
        innerHeight,
        colophon !== null,
      );
      loop.kick();
    };

    const place = (pose: ScrollPose, toolkit: InkToolkit): void => {
      const { width, height } = size;
      camera.position.set(pose.x, pose.y, pose.z);
      camera.rotation.set(pose.pitch, pose.yaw, 0, "YXZ");
      camera.fov = pose.fov;
      camera.aspect = width / height;
      camera.setViewOffset(width, height, -pose.px * width, pose.py * height, width, height);
      camera.updateProjectionMatrix();
      toolkit.uniforms.uFog.value = 27 + Math.max(0, pose.y - 3) * 3.4;
      toolkit.uniforms.uPx.value = (2 * Math.tan((pose.fov * Math.PI) / 360)) / height;
    };

    const resize = (): void => {
      size.width = stage.clientWidth || innerWidth;
      size.height = stage.clientHeight || innerHeight;
      size.wide = wideQuery.matches;
      renderer.setPixelRatio(pixelRatio(devicePixelRatio, size.width < size.height));
      renderer.setSize(size.width, size.height, false);
      measure();
    };

    const draw = (now: number): void => {
      if (!toolkit || !scene) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      simSec = advanceSimTime(simSec, dt, paused);
      toolkit.uniforms.uTime.value = simSec;
      const target = progressAt(marks, scrollY);
      progress = followProgress(progress ?? target, target, dt, paused);
      place(scrollPose(progress, size), toolkit);
      renderer.clear();
      renderer.render(scene, camera);
      margin.draw(renderer, size.width, size.height, size.wide);
      if (!paused || progress !== Math.round(target)) loop.kick();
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
    addEventListener("scroll", () => loop.kick(), { ...on, passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    for (const element of document.querySelectorAll("[data-garden-margin]")) {
      observer.observe(element);
    }
    listeners.signal.addEventListener("abort", () => observer.disconnect());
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
  let garden: ReturnType<typeof startScrollGarden> = null;
  try {
    if (stage !== null) garden = startScrollGarden(stage, season, time, leaveKeepingPlace);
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
        leaveKeepingPlace();
        garden.stop();
      } catch (err) {
        console.error(err);
        leave();
      }
    },
    { signal: wiring.signal },
  );
}

if (document.readyState === "complete") boot();
else addEventListener("load", boot, { once: true });
