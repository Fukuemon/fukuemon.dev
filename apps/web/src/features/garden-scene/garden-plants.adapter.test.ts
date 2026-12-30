import { type BufferGeometry, Group, Mesh, ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import type { Season, TimeOfDay } from "../../domain/season";
import { present } from "../../shared/lib/present.logic";
import type { LeafInstance, LeafMeshOptions } from "./ink/ink-leaves.adapter";
import type { InkToolkit } from "./ink/ink-materials.adapter";
import type { StrokeBufferData } from "./ink/ink-strokes.logic";
import { createScrollFalling, createScrollPlants } from "./garden-plants.adapter";
import { drainSteps } from "./ink/steps.logic";

type LeafCall = Readonly<{ items: readonly LeafInstance[]; options: LeafMeshOptions }>;

function makeStubToolkit() {
  const leaves: LeafCall[] = [];
  const strokes: StrokeBufferData[] = [];
  const toolkit: Pick<
    InkToolkit,
    "createSolidMaterial" | "createInkedMesh" | "createStrokeMesh" | "createLeafMesh"
  > = {
    createSolidMaterial: () => new ShaderMaterial(),
    createInkedMesh(geometry: BufferGeometry, material: ShaderMaterial): Group {
      return new Group().add(new Mesh(geometry, material));
    },
    createStrokeMesh(data: StrokeBufferData): Mesh {
      strokes.push(data);
      return new Mesh();
    },
    createLeafMesh(items: readonly LeafInstance[], options: LeafMeshOptions = {}): Mesh {
      leaves.push({ items, options });
      return new Mesh();
    },
  };
  return { toolkit, leaves, strokes };
}

function fallingOf(season: Season, time: TimeOfDay) {
  const { toolkit, leaves } = makeStubToolkit();
  if (createScrollFalling(toolkit, season, time) === null) return null;
  const { items, options } = present(leaves[0]);
  return {
    count: items.length,
    tiles: [...new Set(items.map((item) => item.tile))],
    fall: options.fall,
    glow: options.glow,
  };
}

const petals = { count: 90, tiles: [13], fall: true, glow: false };
const maple = { count: 60, tiles: [14], fall: true, glow: false };
const snow = { count: 240, tiles: [15], fall: true, glow: false };
const fireflies = { count: 46, tiles: [15], fall: true, glow: true };

describe("createScrollFalling", () => {
  it.each([
    ["spring", "morning", petals],
    ["spring", "day", petals],
    ["spring", "evening", petals],
    ["spring", "night", petals],
    ["summer", "morning", null],
    ["summer", "day", null],
    ["summer", "evening", fireflies],
    ["summer", "night", fireflies],
    ["autumn", "morning", maple],
    ["autumn", "day", maple],
    ["autumn", "evening", maple],
    ["autumn", "night", maple],
    ["winter", "morning", snow],
    ["winter", "day", snow],
    ["winter", "evening", snow],
    ["winter", "night", snow],
  ] as const)("%s の %s は、季節と時間帯に合う舞う物を作る", (season, time, expected) => {
    expect(fallingOf(season, time)).toStrictEqual(expected);
  });
});

function plantsOf(season: Season, time: TimeOfDay) {
  const stub = makeStubToolkit();
  drainSteps(createScrollPlants(stub.toolkit, season, time));
  return stub;
}

/** 雪吊りの縄の筆線（濃さ 0.8、かすれ 0.3）を持つ筆線のメッシュを数える */
const snowRopeMeshes = (strokes: readonly StrokeBufferData[]): number =>
  strokes.filter(({ brushes }) =>
    brushes.some(
      (value, i) =>
        i % 4 === 0 && value === Math.fround(0.8) && brushes[i + 1] === Math.fround(0.3),
    ),
  ).length;

describe("createScrollPlants", () => {
  it.each([
    ["morning", 0],
    ["day", 0],
    ["evening", 3],
    ["night", 3],
  ] as const)("%s は、灯籠の光を %i 個置く", (time, expected) => {
    const { leaves } = plantsOf("spring", time);
    expect(leaves.filter(({ options }) => options.glow).length).toBe(expected);
  });

  it.each([
    ["spring", []],
    ["summer", []],
    ["autumn", []],
    ["winter", [0, 1, 3]],
  ] as const)("%s の松の雪の葉は、タイル %j を使う", (season, expected) => {
    const { leaves } = plantsOf(season, "day");
    const snowTiles = leaves.flatMap(({ items }) =>
      items.filter((item) => item.alpha === 1.5).map((item) => item.tile),
    );
    expect([...new Set(snowTiles)].toSorted((a, b) => a - b)).toStrictEqual(expected);
  });

  it.each([
    ["spring", [4, 5]],
    ["summer", [4, 8, 9]],
    ["autumn", [6, 7]],
    ["winter", []],
  ] as const)("%s の植栽は、桜、紅葉、青葉のうちタイル %j を使う", (season, expected) => {
    const { leaves } = plantsOf(season, "day");
    // constraint: 4〜9 は桜、紅葉、青葉のタイル。夏の 4 は蓮の花で、冬の枯れ枝はどれも使わない
    const tiles = new Set(
      leaves.flatMap(({ items }) =>
        items.map((item) => item.tile).filter((tile) => tile >= 4 && tile <= 9),
      ),
    );
    expect([...tiles].toSorted((a, b) => a - b)).toStrictEqual(expected);
  });

  it.each([
    ["spring", 0],
    ["summer", 0],
    ["autumn", 0],
    ["winter", 10],
  ] as const)("%s は、雪吊りを %i 本の松に掛ける", (season, expected) => {
    expect(snowRopeMeshes(plantsOf(season, "day").strokes)).toBe(expected);
  });
});
