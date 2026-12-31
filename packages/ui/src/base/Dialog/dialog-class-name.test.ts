import { describe, expect, it } from "vite-plus/test";

import { dialogClassNames } from "./dialog-class-name";

describe("dialogClassNames", () => {
  it("7 つの部分の全てに、空でないクラス名を返す", () => {
    const names = Object.values(dialogClassNames());
    expect(names).toHaveLength(7);
    expect(names.filter((name) => name === "")).toStrictEqual([]);
  });
});
