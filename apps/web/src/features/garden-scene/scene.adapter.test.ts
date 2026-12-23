import { describe, expect, it } from "vitest";
import { POND_RIM_STONES, pondRimPoint } from "./scene-nature.adapter";
import { gateAndWallBoxes } from "./scene-structures.adapter";
import { groundScale } from "./scene-terrain.adapter";
import { GATE, POND } from "../../domain/layout";
import { present } from "../../shared/lib/present.logic";

describe("groundScale", () => {
  it("地面の中央の x と、奥の端の z を、テクスチャの中央と上端に置く", () => {
    const g = groundScale(2048, 2048);
    expect([g.px(0), g.pz(-17)]).toStrictEqual([1024, 0]);
  });

  it("1 m あたりの px を、幅 32 m、奥行き 30 m で割って決める", () => {
    const g = groundScale(3200, 3000);
    expect([g.sx, g.sz]).toStrictEqual([100, 100]);
  });
});

describe("gateAndWallBoxes", () => {
  const boxes = gateAndWallBoxes();
  const gateWood = GATE.posts.length + GATE.beams.length + GATE.arms.length + 2;

  it("門の木の箱、屋根の 3 枚、塀 5 枚とその屋根の順に置く", () => {
    expect(boxes.map((b) => b.material)).toStrictEqual([
      ...Array<"wood">(gateWood).fill("wood"),
      "roof",
      "roof",
      "roof",
      ...Array.from({ length: 5 }, () => ["plaster", "roof"] as const).flat(),
    ]);
  });

  it("屋根の 2 つの面だけを、前後に反対の向きへ傾ける", () => {
    const tilts = boxes.flatMap((b) => (b.tilt === undefined ? [] : [b.tilt]));
    expect({ count: tilts.length, sum: present(tilts[0]) + present(tilts[1]) }).toStrictEqual({
      count: 2,
      sum: 0,
    });
  });

  it("門の左右の扉と塀は、x を反転した位置に置く", () => {
    const doors = boxes.slice(gateWood - 2, gateWood).map((b) => b.box[0]);
    expect(doors[0]).toBe(-present(doors[1]));
  });
});

describe("pondRimPoint", () => {
  it("縁の石を、池の中心から池の楕円より少し外に置く", () => {
    const d = Array.from({ length: POND_RIM_STONES }, (_, i) => {
      const [x, z] = pondRimPoint(i);
      return Math.hypot(x - POND.x, z - POND.z);
    });
    expect({
      inside: d.filter((v) => v < Math.min(POND.rx, POND.rz)).length,
      outside: d.filter((v) => v > Math.max(POND.rx, POND.rz) + 0.12 + 1e-9).length,
    }).toStrictEqual({ inside: 0, outside: 0 });
  });
});
