import { describe, expect, it } from "vitest";
import { INK_ATLAS_TILES, type InkAtlasTile } from "./ink-leaves.adapter";

describe("INK_ATLAS_TILES", () => {
  it("4×4 アトラス内に重複のないタイル番号を割り当てている", () => {
    const tiles: readonly InkAtlasTile[] = Object.values(INK_ATLAS_TILES);
    expect(new Set(tiles).size).toBe(tiles.length);
    for (const tile of tiles) {
      expect(Number.isInteger(tile)).toBe(true);
      expect(tile).toBeGreaterThanOrEqual(0);
      expect(tile).toBeLessThan(16);
    }
  });
});
