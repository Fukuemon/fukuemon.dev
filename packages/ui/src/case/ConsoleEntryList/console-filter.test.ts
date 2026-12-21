import { describe, expect, it } from "vitest";

import type { ConsoleEntry, ConsoleLevel } from "./ConsoleEntryList";
import { filterEntries, LEVELS, resolveTabStopId, toggleLevel } from "./console-filter";

const entry = (id: string, level: ConsoleLevel): ConsoleEntry => ({
  id,
  level,
  source: "test",
  args: [{ kind: "string", value: id }],
});

const entries: ConsoleEntry[] = [
  entry("1", "log"),
  entry("2", "error"),
  entry("3", "log"),
  entry("4", "warn"),
];

describe("filterEntries", () => {
  it("選んだログレベルの行だけを、起きた順のまま返す", () => {
    const { visible } = filterEntries(entries, new Set<ConsoleLevel>(["log", "warn"]));
    expect(visible.map((e) => e.id)).toEqual(["1", "3", "4"]);
  });

  it("選んでいないログレベルの行の数も、全ての行から数える", () => {
    const { counts } = filterEntries(entries, new Set<ConsoleLevel>(["error"]));
    expect(counts).toEqual({ debug: 0, log: 2, info: 0, warn: 1, error: 1 });
  });

  it("何も選んでいないときは、行を返さない", () => {
    expect(filterEntries(entries, new Set()).visible).toEqual([]);
  });

  it("行が無いときは、数を全て 0 にする", () => {
    expect(filterEntries([], new Set(LEVELS))).toEqual({
      visible: [],
      counts: { debug: 0, log: 0, info: 0, warn: 0, error: 0 },
    });
  });
});

describe("toggleLevel", () => {
  it("選んでいないログレベルを足す", () => {
    expect([...toggleLevel(new Set<ConsoleLevel>(["log"]), "warn")]).toEqual(["log", "warn"]);
  });

  it("選んでいるログレベルを外す", () => {
    expect([...toggleLevel(new Set<ConsoleLevel>(["log", "warn"]), "log")]).toEqual(["warn"]);
  });

  it("元の集合を変えない", () => {
    const levels = new Set<ConsoleLevel>(["log"]);
    toggleLevel(levels, "error");
    expect([...levels]).toEqual(["log"]);
  });
});

describe("resolveTabStopId", () => {
  it("止まっていた行が見えているときは、その行にする", () => {
    expect(resolveTabStopId(entries, "2")).toBe("2");
  });

  it("止まっていた行が見えないときは、一番新しい行にする", () => {
    expect(resolveTabStopId(entries, "missing")).toBe("4");
  });

  it("まだどの行にも止まっていないときは、一番新しい行にする", () => {
    expect(resolveTabStopId(entries, undefined)).toBe("4");
  });

  it("行が無いときは undefined を返す", () => {
    expect(resolveTabStopId([], "1")).toBeUndefined();
  });
});
