import { CanvasTexture } from "three";
import { describe, expect, it, vi } from "vitest";
import { createInkToolkit } from "./ink-materials.adapter";
import { drainSteps } from "./steps.logic";

vi.mock(import("./ink-leaves.adapter"), async (importOriginal) => ({
  ...(await importOriginal()),
  // constraint: アトラスの描画は canvas の 2D コンテキストが要り、node の実行環境には無いので差し替える(2027-01-02 に vitest の設定で確認)
  *createInkAtlasTexture() {
    return new CanvasTexture();
  },
}));

describe("createSolidMaterial", () => {
  it("evenTint を指定した面だけ uEven を 1 にする", () => {
    const toolkit = drainSteps(createInkToolkit());

    expect(toolkit.createSolidMaterial({ evenTint: true }).uniforms["uEven"]?.value).toBe(1);
    expect(toolkit.createSolidMaterial().uniforms["uEven"]?.value).toBe(0);
  });
});
