import { describe, expect, it } from "vitest";

import { readFetchFailure } from "./fetch-failure.logic";

describe("readFetchFailure", () => {
  it.each([
    ["npm error code ECONNREFUSED", "source"],
    ["npm error code ENOENT\nnpm error syscall spawn git", "source"],
    ["npm error code E429", "registry"],
    ["npm error code E500", "registry"],
    ["npm error code E502", "registry"],
    ["npm error code E503", "registry"],
    ["npm error code E504", "registry"],
    ["npm error code ECONNRESET", "registry"],
    ["npm error code E404", undefined],
    ["npm error code ENOENT\nnpm error syscall open", undefined],
    ["npm error code EACCES", undefined],
    ["connect ECONNREFUSED 127.0.0.1:5432", undefined],
  ])("%j は %s にする", (output, expected) => {
    expect(readFetchFailure(output)).toBe(expected);
  });

  it("語の間の色の制御文字を除いて読む", () => {
    expect(readFetchFailure("npm \u001B[31merror\u001B[39m \u001B[94mcode\u001B[39m E503")).toBe(
      "registry",
    );
  });
});
