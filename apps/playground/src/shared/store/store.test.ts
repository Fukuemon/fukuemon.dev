import { describe, expect, it } from "vitest";

import { createStore } from "./store";

describe("createStore", () => {
  it("初期値を返し、set した値に替える", () => {
    const store = createStore(1);
    store.set(2);
    expect(store.getSnapshot()).toBe(2);
  });

  it("値が変わったときだけ、購読を外すまで知らせる", () => {
    const store = createStore("a");
    const seen: string[] = [];
    const unsubscribe = store.subscribe(() => seen.push(store.getSnapshot()));
    store.set("a");
    store.set("b");
    unsubscribe();
    store.set("c");
    expect(seen).toStrictEqual(["b"]);
  });
});
