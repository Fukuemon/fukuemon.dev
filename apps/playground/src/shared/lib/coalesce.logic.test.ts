import { describe, expect, it, vi } from "vitest";

import { coalesce } from "./coalesce.logic";

const gated = () => {
  const releases: ((result: number) => void)[] = [];
  const run = vi.fn(() => new Promise<number>((resolve) => releases.push(resolve)));
  const release = async (result: number) => {
    releases.shift()?.(result);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { run, release };
};

describe("coalesce", () => {
  it("重ねた呼び出しは、もう 1 回にまとめて、最後の引数と結果で finish を呼ぶ", async () => {
    const { run, release } = gated();
    const finish = vi.fn((result: number, latest: string) => `${latest}:${result}`);
    const call = coalesce(run, finish);
    const results = [call("a"), call("b"), call("c")];
    await release(1);
    await release(2);
    await expect(Promise.all(results)).resolves.toStrictEqual(["c:2", "c:2", "c:2"]);
    expect([run.mock.calls.length, finish.mock.calls.length]).toStrictEqual([2, 1]);
  });

  it("finish の途中の呼び出しは、新しい実行として始める", async () => {
    let result = 0;
    const run = vi.fn(async () => ++result);
    let inner: Promise<string> | undefined;
    const call: (argument: string) => Promise<string> = coalesce(
      run,
      (value: number, latest: string) => {
        if (latest === "outer") inner = call("inner");
        return `${latest}:${value}`;
      },
    );
    await expect(call("outer")).resolves.toBe("outer:1");
    await expect(inner).resolves.toBe("inner:2");
    await expect(call("after")).resolves.toBe("after:3");
  });

  it("finish の途中に始めた実行は、前の後始末の後も重ねた呼び出しをまとめる", async () => {
    const { run, release } = gated();
    let inner: Promise<string> | undefined;
    const call: (argument: string) => Promise<string> = coalesce(
      run,
      (value: number, latest: string) => {
        if (latest === "outer") inner = call("inner");
        return `${latest}:${value}`;
      },
    );
    const outer = call("outer");
    await release(1);
    const queued = call("queued");
    await release(2);
    await release(3);
    await expect(Promise.all([outer, inner, queued])).resolves.toStrictEqual([
      "outer:1",
      "queued:3",
      "queued:3",
    ]);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("run が失敗した後の呼び出しは、新しく始める", async () => {
    const run = vi.fn(async () => 1);
    run.mockRejectedValueOnce(new Error("失敗"));
    const call = coalesce(run, (result: number) => result);
    await expect(call(undefined)).rejects.toThrow("失敗");
    await expect(call(undefined)).resolves.toBe(1);
  });

  it("merge を渡すと、重ねた呼び出しの引数をまとめて finish に渡す", async () => {
    const { run, release } = gated();
    const call = coalesce(
      run,
      (_result: number, latest: string) => latest,
      (previous, next) => `${previous}${next}`,
    );
    const results = [call("a"), call("b"), call("c")];
    await release(1);
    await release(2);
    await expect(Promise.all(results)).resolves.toStrictEqual(["abc", "abc", "abc"]);
  });
});
