import { describe, expect, it } from "vitest";

import {
  type ReloadMarkEnv,
  consumeReloadMark,
  placeReloadMark,
  reloadMarkName,
  watchReloadMark,
} from "./reload-mark.adapter";
import { fakeStorage as memoryStorage } from "../../../../shared/lib/fake-storage.logic";

const iPhone = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
  maxTouchPoints: 5,
  vendor: "Apple Computer, Inc.",
};
const desktop = { userAgent: "Mozilla/5.0 (X11; Linux x86_64)", maxTouchPoints: 0, vendor: "" };

/** タブの sessionStorage の代わり。同じタブのページと枠は、1 つを共有する。 */
function fakeStorage({ failGet = false, failSet = false } = {}) {
  const values = new Map<string, string>();
  const storage = memoryStorage({
    getItem: (key: string) => {
      if (failGet) throw new Error("SecurityError");
      return values.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (failSet) throw new Error("QuotaExceededError");
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  });
  return { storage, values };
}

/** 1 つのページ。pagehide と pageshow をテストから出す。 */
function fakePage(storage: () => Storage, device = iPhone) {
  const events = new EventTarget();
  const env: ReloadMarkEnv = { device: () => device, storage, events };
  return {
    env,
    hide: () => events.dispatchEvent(new Event("pagehide")),
    show: () => events.dispatchEvent(new Event("pageshow")),
  };
}

const A = "node:a/one";
const B = "node:b/two";

describe("watchReloadMark", () => {
  it("印が無いときは読み込み直しとせず、動いている間の印を置く", () => {
    const { storage, values } = fakeStorage();
    const page = fakePage(() => storage);
    expect({ reloaded: watchReloadMark(A, page.env), marks: [...values.keys()] }).toStrictEqual({
      reloaded: false,
      marks: [reloadMarkName(A)],
    });
  });

  it("前のページが pagehide を通らずに終わったときは、読み込み直しとする", () => {
    const { storage } = fakeStorage();
    watchReloadMark(A, fakePage(() => storage).env);
    expect(watchReloadMark(A, fakePage(() => storage).env)).toBe(true);
  });

  it("読み込み直したページがまた pagehide を通らずに終わったときも、読み込み直しとする", () => {
    const { storage } = fakeStorage();
    const opened = [1, 2, 3].map(() => watchReloadMark(A, fakePage(() => storage).env));
    expect(opened).toStrictEqual([false, true, true]);
  });

  it("2 枠のうち一方の pagehide では、その枠の印だけを消す", () => {
    const { storage, values } = fakeStorage();
    const pageA = fakePage(() => storage);
    watchReloadMark(A, pageA.env);
    watchReloadMark(B, fakePage(() => storage).env);
    pageA.hide();
    expect([...values.keys()]).toStrictEqual([reloadMarkName(B)]);
  });

  it("訪問者が読み込み直したとき（pagehide を通ったとき）は、読み込み直しとしない", () => {
    const { storage } = fakeStorage();
    const first = fakePage(() => storage);
    watchReloadMark(A, first.env);
    first.hide();
    expect(watchReloadMark(A, fakePage(() => storage).env)).toBe(false);
  });

  it("back/forward cache から戻ったときは、pageshow で印を置き直す", () => {
    const { storage, values } = fakeStorage();
    const page = fakePage(() => storage);
    watchReloadMark(A, page.env);
    page.hide();
    const hidden = values.has(reloadMarkName(A));
    page.show();
    expect({ hidden, shown: values.has(reloadMarkName(A)) }).toStrictEqual({
      hidden: false,
      shown: true,
    });
  });

  it("iOS と iPadOS の外では、印が残っていても読み込み直しとせず、印を置かない", () => {
    const { storage, values } = fakeStorage();
    values.set(reloadMarkName(A), "1");
    const page = fakePage(() => storage, desktop);
    expect({
      reloaded: watchReloadMark(A, page.env),
      marks: [...values.keys()],
    }).toStrictEqual({ reloaded: false, marks: [reloadMarkName(A)] });
  });

  it("navigator が無い環境では、読み込み直しとしない", () => {
    const { storage } = fakeStorage();
    const env: ReloadMarkEnv = {
      device: () => undefined,
      storage: () => storage,
      events: new EventTarget(),
    };
    expect(watchReloadMark(A, env)).toBe(false);
  });

  it("同じタブの記事で別のプロジェクトを順に開いたときは、先の枠の印で後の枠を読み込み直しとしない", () => {
    const { storage, values } = fakeStorage();
    watchReloadMark(A, fakePage(() => storage).env);
    expect({
      reloaded: watchReloadMark(B, fakePage(() => storage).env),
      marks: [...values.keys()],
    }).toStrictEqual({ reloaded: false, marks: [reloadMarkName(A), reloadMarkName(B)] });
  });

  it("別のプロジェクトを 2 枠で開き、一方だけを読み込み直すと、他方の印で読み込み直しとせず、他方の印を消さない", () => {
    const { storage, values } = fakeStorage();
    watchReloadMark(A, fakePage(() => storage).env);
    const other = fakePage(() => storage);
    watchReloadMark(B, other.env);
    // A の枠だけが、pagehide を通らずに読み込み直される
    expect({
      reloaded: watchReloadMark(A, fakePage(() => storage).env),
      otherMark: values.has(reloadMarkName(B)),
    }).toStrictEqual({ reloaded: true, otherMark: true });
  });

  it("sessionStorage を取得できないときは、読み込み直しとせず、例外を投げない", () => {
    const page = fakePage(() => {
      throw new Error("SecurityError");
    });
    expect(watchReloadMark(A, page.env)).toBe(false);
  });

  it("sessionStorage を読めないときは、読み込み直しとせず、例外を投げない", () => {
    const { storage } = fakeStorage({ failGet: true });
    expect(watchReloadMark(A, fakePage(() => storage).env)).toBe(false);
  });

  it("sessionStorage に書き込めないときは、印が残っていても読み込み直しとせず、例外を投げない", () => {
    const { storage, values } = fakeStorage({ failSet: true });
    values.set(reloadMarkName(A), "1");
    expect(watchReloadMark(A, fakePage(() => storage).env)).toBe(false);
  });

  it("pagehide と pageshow で読み書きが例外を投げても、外へ出さない", () => {
    const { storage } = fakeStorage();
    const page = fakePage(() => storage);
    watchReloadMark(A, page.env);
    storage.removeItem = () => {
      throw new Error("SecurityError");
    };
    storage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(() => {
      page.hide();
      page.show();
    }).not.toThrow();
  });
});

describe("consumeReloadMark と placeReloadMark", () => {
  it("開いたときに残っていた印を読んで消し、起動を始めるときに印を置く", () => {
    const { storage, values } = fakeStorage();
    const first = fakePage(() => storage);
    const observed1 = consumeReloadMark(A, first.env);
    const observed2 = values.has(reloadMarkName(A));

    placeReloadMark(A, first.env);
    const observed3 = values.has(reloadMarkName(A));

    const second = fakePage(() => storage);
    expect([
      observed1,
      observed2,
      observed3,
      consumeReloadMark(A, second.env),
      values.has(reloadMarkName(A)),
    ]).toStrictEqual([false, false, true, true, false]);
  });

  it("iOS と iPadOS の外では印を読まず、置きもしない", () => {
    const { storage, values } = fakeStorage();
    values.set(reloadMarkName(A), "1");
    const page = fakePage(() => storage, desktop);
    const observed1 = consumeReloadMark(A, page.env);
    placeReloadMark(B, page.env);
    expect([observed1, [...values.keys()]]).toStrictEqual([false, [reloadMarkName(A)]]);
  });

  it("sessionStorage の読み書きが失敗しても例外を外へ出さない", () => {
    const { storage } = fakeStorage({ failGet: true, failSet: true });
    const page = fakePage(() => storage);
    const consumed = consumeReloadMark(A, page.env);
    placeReloadMark(A, page.env);
    expect(consumed).toBe(false);
  });
});
