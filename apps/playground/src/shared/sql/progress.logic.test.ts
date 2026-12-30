import { describe, expect, it } from "vitest";

import { progressLabel } from "./progress.logic";

const failed = { kind: "failed", error: { message: "PGlite を読み込めませんでした" } } as const;

describe("progressLabel", () => {
  it.each([
    [{ kind: "loading" } as const, false],
    [{ kind: "loading" } as const, true],
    [{ kind: "seeding" } as const, false],
    [{ kind: "seeding" } as const, true],
  ])(
    "%o の間は、実行しているか（%s）によらず、同じ文 DB を読み込んでいます を出す",
    (phase, running) => {
      expect(progressLabel(phase, running)).toBe("DB を読み込んでいます");
    },
  );

  it.each([{ kind: "idle" } as const, { kind: "ready" } as const, failed])(
    "%o で実行していないときは、何も出さない",
    (phase) => {
      expect(progressLabel(phase, false)).toBeUndefined();
    },
  );

  it.each([{ kind: "idle" } as const, failed])(
    "%o で実行している間は、DB の読み込みから始まるので、DB を読み込んでいます と出す",
    (phase) => {
      expect(progressLabel(phase, true)).toBe("DB を読み込んでいます");
    },
  );

  it("読み込んだ後（ready）に実行している間は、SQL を実行しています と出す", () => {
    expect(progressLabel({ kind: "ready" }, true)).toBe("SQL を実行しています");
  });
});
