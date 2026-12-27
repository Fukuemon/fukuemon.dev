import { afterEach, describe, expect, it, vi } from "vitest";
import { runSteps, yieldToMain, type StepsContext } from "./build-steps.adapter";
import type { Steps } from "./ink/steps.logic";

/** 段を 1 つ進めるごとに `stepMs` だけ時刻が進み、何をしたかを順に記録する */
function harness(stepMs: number, stopAfterYields = Number.POSITIVE_INFINITY) {
  const log: string[] = [];
  let time = 0;
  let yields = 0;
  function* steps(count: number): Steps<string> {
    try {
      for (let i = 1; i <= count; i++) {
        time += stepMs;
        log.push(`step${i}`);
        yield;
      }
      return "built";
    } finally {
      log.push("closed");
    }
  }
  const ctx: StepsContext = {
    sliceMs: 8,
    now: () => time,
    yieldToMain: () => {
      yields++;
      log.push("yield");
      return Promise.resolve();
    },
    shouldStop: () => yields >= stopAfterYields,
  };
  return { log, ctx, steps };
}

describe("yieldToMain", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("scheduler が無い場合も解決する", async () => {
    expect("scheduler" in globalThis).toBe(false);
    await expect(yieldToMain()).resolves.toBeUndefined();
  });

  it("scheduler はあるが yield が無い場合も解決する", async () => {
    vi.stubGlobal("scheduler", {});
    await expect(yieldToMain()).resolves.toBeUndefined();
  });

  it("scheduler.yield がある場合は、それで空ける", async () => {
    const schedulerYield = vi.fn(() => Promise.resolve());
    vi.stubGlobal("scheduler", { yield: schedulerYield });
    await yieldToMain();
    expect(schedulerYield).toHaveBeenCalledOnce();
  });
});

describe("runSteps", () => {
  it("最初の段の前と最後の段の後に必ず 1 回ずつ空ける", async () => {
    const { log, ctx, steps } = harness(1);
    const result = await runSteps(steps(2), ctx);
    expect({ result, log }).toStrictEqual({
      result: { kind: "done", value: "built" },
      log: ["yield", "step1", "step2", "closed", "yield"],
    });
  });

  it("8ms に達するまで空けず、達したら次の段の前に空ける", async () => {
    const { log, ctx, steps } = harness(4);
    await runSteps(steps(3), ctx);
    expect(log).toStrictEqual(["yield", "step1", "step2", "yield", "step3", "closed", "yield"]);
  });

  it("止める判定が出たら、次の段を実行せずに段を閉じて stopped を返す", async () => {
    const { log, ctx, steps } = harness(8, 2);
    const result = await runSteps(steps(3), ctx);
    expect({ result, log }).toStrictEqual({
      result: { kind: "stopped" },
      log: ["yield", "step1", "yield", "closed"],
    });
  });

  it("最初に空けた時点で止める判定が出たら、段を 1 つも実行しない", async () => {
    const { log, ctx, steps } = harness(1, 1);
    const result = await runSteps(steps(3), ctx);
    expect({ result, log }).toStrictEqual({ result: { kind: "stopped" }, log: ["yield"] });
  });

  it("最後の段の後に止める判定が出たら、値を返さずに stopped を返す", async () => {
    const { ctx, steps } = harness(1, 2);
    expect(await runSteps(steps(1), ctx)).toStrictEqual({ kind: "stopped" });
  });

  it("段の例外を呼び出し元に渡す", async () => {
    const { ctx } = harness(1);
    function* failing(): Steps<string> {
      yield;
      throw new Error("canvas");
    }
    await expect(runSteps(failing(), ctx)).rejects.toThrow("canvas");
  });
});
