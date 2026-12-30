import { describe, expect, it } from "vitest";
import {
  afterPrepare,
  followSection,
  readingSection,
  requestSwitch,
  trackStarted,
  type FrameState,
} from "./section-switch.logic";

const uncreated: FrameState = { kind: "uncreated" };
const unconnected: FrameState = { kind: "unconnected" };
const connected = (boot: "idle" | "booting" | undefined, started = false): FrameState => ({
  kind: "connected",
  boot,
  started,
});

describe("読んでいる節の判定", () => {
  it.each([
    ["どの区切りもまだ下にある", [500, 900], 800, 0],
    ["2 つ目の区切りが線より上にある", [-400, 359], 800, 1],
    ["区切りが線の上にちょうどある", [-400, 360], 800, 0],
    ["面で見える高さが減ると、線が上がる", [-400, 200], 400, 0],
    ["区切りが 1 つも無い", [], 800, 0],
  ] as const)("%s", (_, tops, height, expected) => {
    expect(readingSection(tops, height)).toBe(expected);
  });
});

describe("起動を始めたかの記録", () => {
  it.each([
    [false, "idle", false],
    [false, "booting", true],
    [false, "failed", true],
    [true, "idle", true],
  ] as const)("%s のとき %s が届くと %s にする", (started, boot, expected) => {
    expect(trackStarted(started, boot)).toBe(expected);
  });
});

describe("読み進めによる自動の切り替え", () => {
  it.each([
    ["同じ節のまま", uncreated, "a", "none"],
    ["iframe を作る前は ID だけを替える", uncreated, "b", "select"],
    ["ready が届かないときは止める", unconnected, "b", "none"],
    ["接続して起動の前は、枠を切り替える", connected("idle"), "b", "navigate"],
    ["state が届くまでは切り替えない", connected(undefined), "b", "none"],
    ["起動を始めた後はボタンを出す", connected("booting", true), "b", "offer"],
    ["起動を始めた後は、idle が届いても自動で切り替えない", connected("idle", true), "b", "offer"],
  ] as const)("%s", (_, frame, readingId, expected) => {
    expect(followSection({ frame, shownId: "a", readingId, choosing: false })).toBe(expected);
  });

  it("訪問者が選んだ切り替えを終えるまでは、自動で切り替えない", () => {
    const input = { frame: connected("idle"), shownId: "a", readingId: "b", choosing: true };
    expect(followSection(input)).toBe("none");
  });
});

describe("訪問者が教材を選んだとき", () => {
  it.each([
    ["iframe を作る前は読み込む", uncreated, "a", "load"],
    ["同じ教材なら開くだけ", unconnected, "a", "open"],
    ["接続していれば保存を先に済ませる", connected("idle"), "b", "prepare"],
    ["接続していなければ確認する", unconnected, "b", "confirm"],
  ] as const)("%s", (_, frame, targetId, expected) => {
    expect(requestSwitch({ frame, shownId: "a", targetId })).toBe(expected);
  });

  it.each([
    ["ready", "navigate"],
    ["confirm", "confirm"],
    ["blocked", "stay"],
  ] as const)("prepare-switch の %s の後は %s にする", (result, expected) => {
    expect(afterPrepare(result)).toBe(expected);
  });
});
