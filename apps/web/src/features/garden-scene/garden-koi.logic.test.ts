import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { present } from "../../shared/lib/present.logic";
import {
  floorPointAt,
  initialKoiState,
  spotAt,
  stepKoi,
  touchKoi,
  type KoiState,
} from "./garden-koi.logic";
import { SCROLL_POND, SCROLL_SAND } from "./garden-layout.logic";
import { scrollPose } from "./scroll-camera.logic";

/** 0.05 秒のコマを、指定の秒数だけ進める */
const run = (state: KoiState, seconds: number, near = true): KoiState => {
  let next = state;
  for (let i = 0; i < Math.round(seconds / 0.05); i++)
    next = stepKoi(next, 0.05, near, false).state;
  return next;
};
const touched = (x: number, z: number): KoiState =>
  present(touchKoi(initialKoiState(), x, z, false));
const distances = (state: KoiState, x: number, z: number) =>
  state.fish.map((fish) => Math.hypot(fish.x - x, fish.z - z));

describe("初期の状態", () => {
  it("6 匹の鯉が、すべて池の上にいる", () => {
    const onPond = initialKoiState().fish.filter((fish) => spotAt(fish.x, fish.z) === "pond");

    expect(onPond).toHaveLength(6);
  });
});

describe("spotAt", () => {
  it.each([
    ["池の中心", SCROLL_POND.x, SCROLL_POND.z, "pond"],
    ["砂の中心", SCROLL_SAND.x, SCROLL_SAND.z, "sand"],
    ["地面", 0, 0, null],
  ] as const)("%s は %s, %s で %s になる", (_, x, z, spot) => {
    expect(spotAt(x, z)).toBe(spot);
  });
});

describe("touchKoi", () => {
  it("地面を押しても、状態を返さない", () => {
    expect(touchKoi(initialKoiState(), 0, 0, false)).toBeNull();
  });

  it("アニメーションがオフのときは、池を押しても状態を返さない", () => {
    expect(touchKoi(initialKoiState(), SCROLL_POND.x, SCROLL_POND.z, true)).toBeNull();
  });

  it("5 回押すと、最初の枠を使い回す", () => {
    let state = initialKoiState();
    for (let i = 0; i < 5; i++) {
      state = present(touchKoi(state, SCROLL_POND.x + i * 0.1, SCROLL_POND.z, false));
    }

    expect(state.rings.map((ring) => ring?.x)).toStrictEqual(
      [4, 1, 2, 3].map((i) => SCROLL_POND.x + i * 0.1),
    );
  });
});

describe("stepKoi", () => {
  it("時間が進むと、鯉の位置が変わる", () => {
    const before = initialKoiState();

    expect(run(before, 1).fish).not.toStrictEqual(before.fish);
  });

  it("アニメーションがオフのときは、状態を変えない", () => {
    const before = touched(SCROLL_POND.x, SCROLL_POND.z);

    expect(stepKoi(before, 0.05, true, true)).toStrictEqual({ state: before, demand: 0 });
  });

  it("池が見えない場所では、鯉を進めない", () => {
    const before = initialKoiState();

    expect(run(before, 1, false).fish).toStrictEqual(before.fish);
  });

  it("泳ぎ続けても、池の外へ出ない", () => {
    const outside = run(initialKoiState(), 60).fish.filter(
      (fish) => spotAt(fish.x, fish.z) !== "pond",
    );

    expect(outside).toStrictEqual([]);
  });

  it("池を押すと、6 匹がすべて押した場所の近くへ集まる", () => {
    const state = run(touched(SCROLL_POND.x + 1, SCROLL_POND.z), 4.5);

    expect(Math.max(...distances(state, SCROLL_POND.x + 1, SCROLL_POND.z))).toBeLessThan(1.2);
  });

  it.each([
    ["波紋", SCROLL_POND, 3.3, 1],
    ["波紋", SCROLL_POND, 3.5, 0],
    ["砂の輪", SCROLL_SAND, 10.9, 1],
    ["砂の輪", SCROLL_SAND, 11.1, 0],
  ])("%s は、付けてから %s 秒後に %i 個ある", (_, spot, seconds, count) => {
    const state = run(touched(spot.x, spot.z), seconds);

    expect(state.rings.filter((ring) => ring !== null)).toHaveLength(count);
  });

  it.each([
    ["池が見え、輪が無い", initialKoiState(), true, 1],
    ["池が見えず、輪が無い", initialKoiState(), false, 0],
    ["波紋が動く", touched(SCROLL_POND.x, SCROLL_POND.z), false, 2],
    ["砂の輪が広がる", touched(SCROLL_SAND.x, SCROLL_SAND.z), false, 2],
    ["砂の輪が止まって見える", run(touched(SCROLL_SAND.x, SCROLL_SAND.z), 4), false, 1],
    ["砂の輪が薄れる", run(touched(SCROLL_SAND.x, SCROLL_SAND.z), 9), false, 2],
  ])("%s ときの描画の要求が合う", (_, state, near, demand) => {
    expect(stepKoi(state, 0.01, near, false).demand).toBe(demand);
  });
});

describe("floorPointAt", () => {
  it.each([
    [0, 375, 812],
    [0, 1280, 800],
    [1.7, 1280, 800],
    [3, 375, 812],
  ])("進み具合 %s、%i×%i で、地面の点を画面へ写してから戻すと同じ点になる", (q, width, height) => {
    const view = { width, height, wide: width > 768 };
    const pose = scrollPose(q, view);
    const camera = new PerspectiveCamera(pose.fov, width / height, 0.05, 420);
    camera.position.set(pose.x, pose.y, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, 0, "YXZ");
    camera.setViewOffset(width, height, -pose.px * width, pose.py * height, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const floor = new Vector3(
      pose.x - Math.sin(pose.yaw) * 9 + 1,
      0,
      pose.z - Math.cos(pose.yaw) * 9,
    );
    const screen = floor.clone().project(camera);

    const hit = floorPointAt(pose, view, {
      x: ((screen.x + 1) / 2) * width,
      y: ((1 - screen.y) / 2) * height,
    });

    expect([hit?.x.toFixed(6), hit?.z.toFixed(6)]).toStrictEqual([
      floor.x.toFixed(6),
      floor.z.toFixed(6),
    ]);
  });

  it("空を指すときは null になる", () => {
    const view = { width: 375, height: 812, wide: false };

    expect(floorPointAt(scrollPose(0, view), view, { x: 187, y: 0 })).toBeNull();
  });
});
