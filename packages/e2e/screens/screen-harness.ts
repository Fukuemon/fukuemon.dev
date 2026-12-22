import { readFileSync } from "node:fs";

/** agent-harness.json の、画面仕様の撮影が使う値。 */
export type ScreenHarness = {
  screens: {
    snapshots_dir: string;
    viewports: Record<"desktop" | "mobile", { width: number; height: number }>;
  };
};

type Size = ScreenHarness["screens"]["viewports"]["desktop"];

function isSize(value: unknown): value is Size {
  if (typeof value !== "object" || value === null) return false;
  if (!("width" in value) || typeof value.width !== "number") return false;
  return "height" in value && typeof value.height === "number";
}

function isScreenHarness(value: unknown): value is ScreenHarness {
  if (typeof value !== "object" || value === null || !("screens" in value)) return false;
  const { screens } = value;
  if (typeof screens !== "object" || screens === null) return false;
  if (!("snapshots_dir" in screens) || typeof screens.snapshots_dir !== "string") return false;
  if (!("viewports" in screens)) return false;
  const { viewports } = screens;
  if (typeof viewports !== "object" || viewports === null) return false;
  return (
    "desktop" in viewports &&
    isSize(viewports.desktop) &&
    "mobile" in viewports &&
    isSize(viewports.mobile)
  );
}

/**
 * agent-harness.json を読む。
 * @param path agent-harness.json の絶対パス
 * @returns 撮影が使う値。形が違うときは例外を投げる
 * @example
 * const harness = readScreenHarness(`${ROOT}agent-harness.json`);
 */
export function readScreenHarness(path: string): ScreenHarness {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isScreenHarness(value)) throw new Error("agent-harness.json の screens の形が違う");
  return value;
}
