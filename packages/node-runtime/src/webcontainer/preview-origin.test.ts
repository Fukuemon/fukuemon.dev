import { describe, expect, it } from "vitest";

import { fakeOf } from "../test/fake-of";
import { ignorePreviewFrame, portOfOrigin } from "./preview-origin";

const open = new Map([
  [3000, "https://abc--3000--x.local-corp.webcontainer-api.io"],
  [4000, "not a url"],
]);

describe("portOfOrigin", () => {
  it.each([
    ["待ち受けているポートの origin", "https://abc--3000--x.local-corp.webcontainer-api.io", 3000],
    ["ほかの origin", "https://evil.example", undefined],
    ["URL として読めないポートしか無い origin", "not a url", undefined],
  ])("%s（%s）には、%s を返す", (_, origin, port) => {
    expect(portOfOrigin(open, origin)).toBe(port);
  });
});

describe("ignorePreviewFrame", () => {
  it("iframe の窓に触れず、呼べる解除の関数を返す", () => {
    const touched: PropertyKey[] = [];
    const contentWindow = new Proxy(fakeOf<Window>({}), {
      get: (_, key) => void touched.push(key),
    });
    const detach = ignorePreviewFrame(3000, contentWindow);
    expect(detach()).toBeUndefined();
    expect(touched).toStrictEqual([]);
  });
});
