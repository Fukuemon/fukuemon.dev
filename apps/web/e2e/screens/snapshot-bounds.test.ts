import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readScreenHarness } from "@fukuemon/e2e/screens";

type Snapshot = {
  viewport: { height: number };
  bounds: Record<string, [number, number, number, number] | undefined>;
};

const isSnapshot = (value: unknown): value is Snapshot =>
  typeof value === "object" && value !== null && "viewport" in value && "bounds" in value;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SNAPSHOTS_DIR = `${ROOT}${readScreenHarness(`${ROOT}agent-harness.json`).screens.snapshots_dir}`;

const inkHeights = readdirSync(SNAPSHOTS_DIR, { recursive: true, encoding: "utf8" })
  .filter((path) => path.endsWith(".bounds.json"))
  .flatMap((path) => {
    const snapshot: unknown = JSON.parse(readFileSync(`${SNAPSHOTS_DIR}/${path}`, "utf8"));
    if (!isSnapshot(snapshot)) throw new Error(`${path} に viewport か bounds がない`);
    const box = snapshot.bounds["薄墨の背景"];
    return box ? [{ path, height: box[3], viewportHeight: snapshot.viewport.height }] : [];
  });

describe("コミット済みの画面仕様の座標", () => {
  it("薄墨の背景を持つスナップショットがある", () => {
    expect(inkHeights).not.toHaveLength(0);
  });

  it.each(inkHeights)("$path の薄墨の背景は撮った画面と同じ高さ", ({ height, viewportHeight }) => {
    expect(height).toBe(viewportHeight);
  });
});
