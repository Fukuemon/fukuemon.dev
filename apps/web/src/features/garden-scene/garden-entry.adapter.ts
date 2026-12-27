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
  type WebGLRenderer,
} from "three";
import { INTRO } from "../../domain/intro-timing";
import { isSeason, isTimeOfDay, type Season, type TimeOfDay } from "../../domain/season";
import { SETTINGS_CHANGE } from "../../shared/site-settings/settings";
import { present } from "../../shared/lib/present.logic";
import { runSteps, yieldToMain } from "./build-steps.adapter";
import type { Steps } from "./ink/steps.logic";
import { createFrameLoop } from "./frame-loop.adapter";
import { pixelRatio } from "./garden-camera.logic";
import type { GardenKoi } from "./garden-koi.adapter";
import { skipsIntro } from "./garden-input.logic";
import { runIntro, type IntroGarden } from "./garden-intro.adapter";
import { createRenderer, releaseRenderer } from "./garden-renderer.adapter";
import { createInkColor, createInkToolkit, type InkToolkit } from "./ink/ink-materials.adapter";
import { INK_TIME_PALETTES, SCROLL_TEXT_COLORS } from "./ink/scene-colors.logic";
import {
  ZERO_POSE_OFFSET,
  applyPoseOffset,
  cardsAlpha,
  enterPose,
  flightAt,
  followPoseOffset,
  followProgress,
  hasPoseOffset,
  planFlight,
  poseOffsetBetween,
  progressAt,
  scrollMarks,
  scrollPose,
  type Flight,
  type PoseOffset,
  type ScrollPose,
} from "./scroll-camera.logic";
import {
  initialSlowState,
  shouldSkipIdleFrame,
  slowPixelScale,
  stepSlowState,
} from "./scroll-frame.logic";
import { SCROLL_MOSS, advanceSimTime } from "./garden-layout.logic";
import { createScrollFalling, createScrollPlants } from "./garden-plants.adapter";
import {
  createScrollBridge,
  createScrollGate,
  createScrollWalls,
  createStructureMaterials,
} from "./garden-structures.adapter";
import {
  createScrollGround,
  createScrollMist,
  createScrollPond,
  createScrollSky,
  createScrollStonesAndSand,
} from "./garden-terrain.adapter";
import { createScrollMargin } from "./scroll-margin.adapter";
import { wireStations } from "./scroll-stations.adapter";

/** 組み立てを、メインスレッドを空けずに続けてよい実時間（ms） */
const SLICE_MS = 8;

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

type BuildOptions = Readonly<{
  season: Season;
  time: TimeOfDay;
  /** true なら、門をくぐる前の状態で組み立て、`enter` か `skip` を待つ */
  intro: boolean;
}>;

/** 組み立ての途中の状態 */
type Build = {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  /** 組み立ての間だけの listener を外す */
  readonly listeners: AbortController;
  readonly shouldStop: () => boolean;
  toolkit: InkToolkit | null;
  /** 組み立ての途中で WebGL のコンテキストを失った */
  lost: boolean;
  /** 組み立ての途中で、イントロを飛ばすキーを押した */
  skipRequested: boolean;
  released: boolean;
  failed: boolean;
};

/** 足す順は、描く順の同点を決めるので変えない */
function* gardenSteps(
  build: Build,
  season: Season,
  time: TimeOfDay,
): Steps<Readonly<{ hasFalling: boolean }>> {
  const { scene } = build;
  const toolkit = yield* createInkToolkit();
  build.toolkit = toolkit;
  applyBasePalette(toolkit, time, season);
  yield;

  scene.add(yield* createScrollSky(toolkit, season, time));
  scene.add(createScrollMist(toolkit));
  scene.add(createScrollGround(toolkit, season, SCROLL_MOSS));
  yield;
  scene.add(yield* createScrollPlants(toolkit, season, time));

  const structureMaterials = createStructureMaterials(toolkit);
  const gate = yield* createScrollGate(toolkit, structureMaterials);
  scene.add(gate.group);
  scene.add(yield* createScrollWalls(toolkit, structureMaterials));

  const stonesAndSand = yield* createScrollStonesAndSand(toolkit);
  scene.add(stonesAndSand.group);
  scene.add(yield* createScrollPond(toolkit, stonesAndSand.stoneMat, time));
  scene.add(yield* createScrollBridge(toolkit, structureMaterials));
  const falling = createScrollFalling(toolkit, season, time);
  if (falling) scene.add(falling);

  return { hasFalling: falling !== null };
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

/** 広い画面の条件。`paper.module.css` の庭の狭い画面の `@media` を裏返したもの */
const WIDE_QUERY = "(width >= 48rem) and (height >= 480px)";

const root = document.documentElement;
const wiring = new AbortController();

function leave(): void {
  wiring.abort();
  root.classList.remove(
    "stage-on",
    "intro",
    "enter",
    "scene-building",
    "scene-ready",
    "garden-ready",
    "no-anim",
  );
}

/** 進み具合がこれを超えると、池に近づいたとみなして鯉を出す。手前でも、画面の形によっては池が見える */
const POND_PROGRESS = 1.35;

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

type Garden = IntroGarden &
  Readonly<{
    pause: (paused: boolean) => void;
    finishPendingLand: () => void;
    /** 鯉と砂のファイルを読み込んで庭に足す。2 回目からの呼び出しは何もしない */
    loadKoi: () => void;
  }>;

type GardenOptions = BuildOptions &
  Readonly<{
    /** 舞う物があり、動かし続ける */
    hasFalling: boolean;
    /** 場所を移るボタンを押したとき、移る前に呼ぶ */
    endIntro: () => void;
    /** 描けなくなったときに呼ぶ */
    onBroken: () => void;
  }>;

function releaseBuild(build: Build): void {
  if (build.released) return;
  build.released = true;
  disposeScene(build.scene, build.toolkit);
  build.toolkit?.dispose();
  releaseRenderer(build.renderer);
}

/** 1 回だけ、ふつうのページに戻して、描く資源を手放す。`reason` があれば記録する */
function failBuild(build: Build, reason?: unknown): void {
  if (build.failed) return;
  build.failed = true;
  if (reason !== undefined) console.error(reason);
  build.listeners.abort();
  root.classList.remove("scene-building");
  try {
    leaveKeepingPlace();
  } finally {
    releaseBuild(build);
  }
}

function beginBuild(stage: HTMLElement, { intro }: BuildOptions): Build | null {
  const canvas = stage.querySelector("canvas");
  if (!canvas) return null;
  ColorManagement.enabled = false;
  const renderer = createRenderer(canvas);
  if (!renderer) return null;
  renderer.outputColorSpace = LinearSRGBColorSpace;

  const listeners = new AbortController();
  const build: Build = {
    canvas,
    renderer,
    scene: new Scene(),
    listeners,
    shouldStop: () =>
      build.lost ||
      !root.classList.contains("stage-on") ||
      root.dataset["garden"] === "off" ||
      (root.classList.contains("intro") && root.classList.contains("ink-failed")),
    toolkit: null,
    lost: false,
    skipRequested: false,
    released: false,
    failed: false,
  };
  const on = { signal: listeners.signal };
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      build.lost = true;
    },
    on,
  );
  if (intro) {
    addEventListener(
      "keydown",
      (e) => {
        if (skipsIntro(e.key)) build.skipRequested = true;
      },
      on,
    );
  }
  root.classList.add("scene-building");
  return build;
}

function startGarden(
  build: Build,
  stage: HTMLElement,
  { time, intro, hasFalling, endIntro, onBroken }: GardenOptions,
): Garden {
  const { canvas, renderer, scene } = build;
  const toolkit = present(build.toolkit);

  let stopped = false;
  let paused = root.dataset["motion"] === "off";
  let last = 0;
  let simSec = 3;
  const listeners = new AbortController();

  let runFrame: (now: number) => void = () => {};
  const loop = createFrameLoop(
    (now) => runFrame(now),
    () => stopped,
  );

  const content = document.querySelector<HTMLElement>("[data-garden-content]");
  /** wait は墨の絵だけを見せて待つ間、enter は門をくぐる間 */
  let phase: "wait" | "enter" | "garden" = intro ? "wait" : "garden";
  let enteredAt = 0;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const clearTimers = (): void => {
    for (const timer of timers.splice(0)) clearTimeout(timer);
  };
  if (intro && content) content.style.opacity = "0";

  const cleanup = (): void => {
    stopped = true;
    clearTimers();
    loop.cancel();
    listeners.abort();
    if (content) content.style.opacity = "";
    releaseBuild(build);
  };

  let finishPendingLand: () => void = () => {};
  let loadKoi: () => void = () => {};

  const broken = (err: unknown): void => {
    if (stopped) return;
    stopped = true;
    console.error(err);
    if (content) content.style.opacity = "";
    finishPendingLand();
    try {
      onBroken();
    } finally {
      cleanup();
    }
  };

  try {
    const camera = new PerspectiveCamera(46, 1, 0.05, 420);
    const colors = SCROLL_TEXT_COLORS[time];
    const palette = INK_TIME_PALETTES[time];
    root.style.setProperty("--scroll-text", colors.text);
    root.style.setProperty("--scroll-sub", colors.sub);
    const margin = createScrollMargin(toolkit, colors.margin, palette.mist);
    listeners.signal.addEventListener("abort", () => margin.dispose());
    renderer.autoClear = false;

    const sections = [...document.querySelectorAll<HTMLElement>("[data-garden-card]")];
    const colophon = document.querySelector("[data-garden-end]");
    const wideQuery = matchMedia(WIDE_QUERY);
    const size = { width: 1, height: 1, wide: false };
    let marks: ReturnType<typeof scrollMarks> = [];
    let progress: number | null = null;
    let currentPose: ScrollPose | null = null;
    let poseOffset: PoseOffset = ZERO_POSE_OFFSET;
    let currentAlpha = 1;
    let currentVeil = 0;
    let interrupted = false;
    let slowState = initialSlowState();
    let idle = false;
    let koi: GardenKoi | null = null;
    let koiRequested = false;
    let flight: {
      plan: Flight;
      start: number | null;
      land: (() => number) | null;
      focus: (() => void) | null;
      landedY: number | null;
    } | null = null;

    finishPendingLand = (): void => {
      if (!flight?.land) return;
      const land = flight.land;
      const focus = flight.focus;
      flight.land = null;
      flight.focus = null;
      try {
        land();
        focus?.();
      } catch (err) {
        console.error(err);
      }
    };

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

    loadKoi = (): void => {
      if (koiRequested) return;
      koiRequested = true;
      import("./garden-koi.adapter")
        .then(({ createGardenKoi }) => {
          if (stopped) return;
          koi = createGardenKoi(toolkit, {
            canvas,
            surface: content ?? document.body,
            signal: listeners.signal,
            pose: () => (phase === "garden" && flight === null && !paused ? currentPose : null),
            onTouch: () => loop.kick(),
          });
          scene.add(koi.root);
          loop.kick();
        })
        // constraint: 鯉と砂は装飾なので、読み込めなくても broken を呼ばず、庭を出したままにする
        .catch((err: unknown) => console.warn("鯉と砂を読み込めなかった", err));
    };

    const place = (pose: ScrollPose, toolkit: InkToolkit): void => {
      const { width, height } = size;
      currentPose = pose;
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
      renderer.setPixelRatio(
        pixelRatio(devicePixelRatio, size.width < size.height) * slowPixelScale(slowState.level),
      );
      renderer.setSize(size.width, size.height, false);
      measure();
    };

    const on = { signal: listeners.signal };
    const stations = wireStations(
      sections,
      (index, land, focus) => {
        endIntro();
        if (flight !== null && flight.plan.to === index) {
          if (focus !== null) {
            if (flight.land !== null) flight.focus = focus;
            else focus();
          }
          loop.kick();
          return;
        }
        const currentProgress = progress ?? progressAt(marks, scrollY);
        const arrived =
          flight === null && !hasPoseOffset(poseOffset) && Math.abs(index - currentProgress) < 0.02;
        interrupted = false;
        poseOffset = ZERO_POSE_OFFSET;
        if (paused || arrived) {
          flight = null;
          currentAlpha = 1;
          currentVeil = 0;
          if (content) content.style.opacity = "";
          land();
          focus?.();
          progress = index;
          stations.mark(Math.min(2, index));
        } else {
          const startPose = currentPose ?? scrollPose(currentProgress, size);
          flight = {
            plan: planFlight(currentProgress, index, startPose, size, currentAlpha, currentVeil),
            start: null,
            land,
            focus,
            landedY: null,
          };
        }
        loop.kick();
      },
      listeners.signal,
    );

    /** 門をくぐる前と間の 1 コマ。待つ間は 1 枚だけを描き、次のコマを予約しない */
    const drawEntering = (now: number, toolkit: InkToolkit, scene: Scene): void => {
      const entering = phase === "enter";
      if (entering) {
        const gap = last ? now - last : 16;
        last = now;
        const slowStep = stepSlowState(slowState, gap, true, paused);
        slowState = slowStep.state;
        if (slowStep.downgraded) resize();
        simSec = advanceSimTime(simSec, Math.min(0.05, gap / 1000), paused);
      }
      const t = entering ? now - enteredAt : 0;
      const { tint, ...pose } = enterPose(t, size);
      const alpha = cardsAlpha(t);
      toolkit.uniforms.uTime.value = simSec;
      toolkit.uniforms.uTint.value = tint;
      place(pose, toolkit);
      progress = 0;
      if (content) content.style.opacity = String(alpha);
      renderer.clear();
      renderer.render(scene, camera);
      margin.draw(renderer, size.width, size.height, size.wide, alpha, 0);
      stations.mark(0);
      if (entering) loop.kick();
    };

    /** 門をくぐる動きを終え、今のスクロールの位置の庭にする。描くのは呼ぶ側が決める */
    const finishEntering = (toolkit: InkToolkit): void => {
      clearTimers();
      phase = "garden";
      idle = false;
      last = 0;
      toolkit.uniforms.uTint.value = 1;
      if (content) content.style.opacity = "";
      measure();
      progress = progressAt(marks, scrollY);
    };

    const draw = (now: number): void => {
      if (document.hidden) {
        last = 0;
        return;
      }
      if (phase !== "garden") {
        drawEntering(now, toolkit, scene);
        return;
      }
      const target = progressAt(marks, scrollY);
      const active =
        flight !== null ||
        (!paused && (hasPoseOffset(poseOffset) || (progress !== null && progress !== target)));
      if (shouldSkipIdleFrame(idle, active, now, last)) {
        loop.kick();
        return;
      }
      const gap = last ? now - last : 16;
      const dt = Math.min(0.05, gap / 1000);
      last = now;
      const slowStep = stepSlowState(slowState, gap, !idle && active, paused);
      slowState = slowStep.state;
      if (slowStep.downgraded) resize();

      let alpha = 1;
      let veil = 0;
      if (flight !== null) {
        flight.start ??= now;
        const frame = flightAt(flight.plan, now - flight.start, size);
        if (frame.swapped && flight.land !== null) {
          const land = flight.land;
          const focus = flight.focus;
          flight.land = null;
          flight.focus = null;
          flight.landedY = land();
          focus?.();
        }
        progress = frame.progress;
        place(frame.pose, toolkit);
        if (frame.done) {
          flight = null;
        } else {
          alpha = frame.alpha;
          veil = frame.veil;
        }
      } else {
        progress = followProgress(progress ?? target, target, dt, paused);
        poseOffset = followPoseOffset(poseOffset, dt, paused);
        place(applyPoseOffset(scrollPose(progress, size), poseOffset), toolkit);
      }

      const demand = koi?.update(dt, (progress ?? target) > POND_PROGRESS, paused) ?? 0;
      const shouldDrift = hasFalling && !paused;
      if (shouldDrift || active || demand > 0) {
        simSec = advanceSimTime(simSec, dt, paused);
      }
      toolkit.uniforms.uTime.value = simSec;

      currentAlpha = alpha;
      currentVeil = veil;
      if (content) content.style.opacity = alpha === 1 ? "" : String(alpha);
      renderer.clear();
      renderer.render(scene, camera);
      margin.draw(renderer, size.width, size.height, size.wide, alpha, veil);

      if (flight === null) {
        if (paused || progress === target) interrupted = false;
        const stationProgress = interrupted ? target : progress;
        stations.mark(Math.min(2, Math.floor(stationProgress + 0.5)));
      }

      const stillMoving =
        flight !== null || (!paused && (hasPoseOffset(poseOffset) || progress !== target));
      idle = !stillMoving && demand < 2;
      // constraint: 鯉を足した後は、舞う物の無い季節も描き続ける(DesignDoc.md の「池の鯉と水と砂の反応」)。待つ間は shouldSkipIdleFrame が間引く
      if (shouldDrift || stillMoving || (koi !== null && !paused)) loop.kick();
      else last = 0;
    };

    runFrame = (now) => {
      try {
        draw(now);
      } catch (err) {
        broken(err);
      }
    };

    addEventListener("resize", resize, on);
    wideQuery.addEventListener("change", resize, on);
    addEventListener(
      "scroll",
      () => {
        if (flight !== null && flight.landedY !== null && Math.abs(scrollY - flight.landedY) > 40) {
          if (currentPose !== null && progress !== null) {
            poseOffset = poseOffsetBetween(currentPose, scrollPose(progress, size));
          }
          flight = null;
          interrupted = true;
          currentAlpha = 1;
          currentVeil = 0;
          if (content) content.style.opacity = "";
        }
        loop.kick();
      },
      { ...on, passive: true },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!document.hidden) {
          last = 0;
          loop.kick();
        }
      },
      on,
    );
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
        if (paused) {
          poseOffset = ZERO_POSE_OFFSET;
          if (flight !== null) {
            finishPendingLand();
            progress = flight.plan.to;
            stations.mark(Math.min(2, flight.plan.to));
            flight = null;
            interrupted = false;
            currentAlpha = 1;
            currentVeil = 0;
            if (content) content.style.opacity = "";
          }
        }
        loop.kick();
      },
      finishPendingLand,
      loadKoi,
      enter(handlers) {
        if (phase !== "wait") return;
        phase = "enter";
        enteredAt = performance.now();
        last = 0;
        idle = false;
        timers.push(
          setTimeout(() => handlers.cards(), INTRO.cards),
          setTimeout(() => {
            finishEntering(toolkit);
            handlers.done();
          }, INTRO.done),
        );
        loop.kick();
      },
      skip() {
        if (phase === "garden") return;
        finishEntering(toolkit);
        loop.runNow(performance.now());
      },
      stop: cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

/** 組み立てを終えた場面を描き、庭を開く。`scene-ready` を待つ側は直後に操作するので、同期で終える */
function openGarden(
  build: Build,
  stage: HTMLElement,
  { hasFalling }: Readonly<{ hasFalling: boolean }>,
  options: BuildOptions,
): void {
  if (build.shouldStop()) {
    failBuild(build);
    return;
  }
  let endIntro: () => void = () => {};
  let opened: Garden | null = null;
  try {
    const garden = startGarden(build, stage, {
      ...options,
      hasFalling,
      endIntro: () => endIntro(),
      onBroken: leaveKeepingPlace,
    });
    opened = garden;
    build.listeners.abort();
    root.classList.remove("scene-building");
    root.classList.add("scene-ready");
    performance.mark("garden-scene-ready");
    root.addEventListener(
      SETTINGS_CHANGE,
      (event) => {
        const change = event.detail;
        if (!("on" in change)) return;
        if (change.name === "motion") {
          if (!change.on) endIntro();
          garden.pause(!change.on);
          return;
        }
        if (change.on) return;
        try {
          garden.finishPendingLand();
          leaveKeepingPlace();
        } catch (err) {
          console.error(err);
          leave();
        } finally {
          garden.stop();
        }
      },
      { signal: wiring.signal },
    );
    const reveal = () => root.classList.add("garden-ready");
    if (!options.intro) {
      reveal();
      garden.loadKoi();
      return;
    }
    endIntro = runIntro(garden, [...document.querySelectorAll<HTMLElement>("[data-garden-card]")], {
      root,
      signal: wiring.signal,
      reveal,
      done: garden.loadKoi,
      leave,
    });
    if (build.skipRequested || root.dataset["motion"] === "off") endIntro();
  } catch (err) {
    try {
      failBuild(build, err);
    } finally {
      opened?.stop();
    }
  }
}

async function buildGarden(build: Build, stage: HTMLElement, options: BuildOptions): Promise<void> {
  try {
    const result = await runSteps(gardenSteps(build, options.season, options.time), {
      sliceMs: SLICE_MS,
      now: () => performance.now(),
      yieldToMain,
      shouldStop: build.shouldStop,
    });
    if (result.kind === "stopped") {
      failBuild(build, build.lost ? "WebGL のコンテキストを失った" : undefined);
      return;
    }
    openGarden(build, stage, result.value, options);
  } catch (err) {
    failBuild(build, err);
  }
}

function boot(): void {
  if (!root.classList.contains("stage-on")) return;
  if (root.dataset["garden"] === "off") {
    leave();
    return;
  }
  const intro = root.classList.contains("intro");
  if (intro && root.classList.contains("ink-failed")) {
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
  const options = { season, time, intro };
  let build: Build | null = null;
  try {
    if (stage !== null) build = beginBuild(stage, options);
  } catch (err) {
    console.error(err);
  }
  if (stage === null || build === null) {
    leave();
    return;
  }
  void buildGarden(build, stage, options);
}

if (document.readyState === "complete") boot();
else addEventListener("load", boot, { once: true });
