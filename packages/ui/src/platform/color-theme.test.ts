import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  applyTheme,
  changeTheme,
  parseThemeChoice,
  readThemeChoice,
  THEME_CHANGE,
  themeScript,
  withoutThemeParam,
  withThemeParam,
} from "./color-theme";

function memory(saved?: string) {
  const items = new Map(saved === undefined ? [] : [["fd-theme", saved]]);
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const blocked = () => {
  throw new DOMException("blocked", "SecurityError");
};

function applied(saved: string | undefined, search = "") {
  const store = memory(saved);
  const dataset: DOMStringMap = {};
  const root = { dataset };
  applyTheme(root, () => store, search);
  return {
    dataset: Object.fromEntries(Object.entries(root.dataset)),
    saved: store.items.get("fd-theme"),
  };
}

describe("applyTheme", () => {
  it("保存していない場合、属性を書かず、キーも作らないこと", () => {
    expect(applied(undefined)).toStrictEqual({ dataset: {}, saved: undefined });
  });

  it.each(["light", "dark"])("保存した値が %s の場合、data-theme に書くこと", (value) => {
    expect(applied(value).dataset).toStrictEqual({ theme: value, themeSetting: value });
  });

  it("保存した値が auto の場合、data-theme を書かないこと", () => {
    expect(applied("auto").dataset).toStrictEqual({ themeSetting: "auto" });
  });

  it("保存した値が決めた値のほかの場合、属性を書かないこと", () => {
    expect(applied("sepia").dataset).toStrictEqual({});
  });

  it("保存できない端末の場合、例外を出さず、属性を書かないこと", () => {
    const dataset: DOMStringMap = {};
    const root = { dataset };
    applyTheme(root, blocked, "");
    expect(Object.fromEntries(Object.entries(root.dataset))).toStrictEqual({});
  });

  it("保存できない端末で URL に値がある場合、開いているページに当てること", () => {
    const dataset: DOMStringMap = {};
    const root = { dataset };
    applyTheme(root, blocked, "?theme=dark");
    expect(Object.fromEntries(Object.entries(root.dataset))).toStrictEqual({
      theme: "dark",
      themeSetting: "dark",
    });
  });

  it.each(["light", "dark", "auto"])(
    "URL の theme が %s の場合、保存した値より先に使い、保存し直すこと",
    (value) => {
      const result = applied("light", `?a=1&theme=${value}`);
      expect(result.saved).toBe(value);
      expect(result.dataset["themeSetting"]).toBe(value);
    },
  );

  it("URL の引数の名前が %74heme の場合、値を保存すること", () => {
    expect(applied("dark", "?%74heme=light").saved).toBe("light");
  });

  it.each(["?theme=sepia", "?theme=", "?theme=DARK", "?theme=%3Cscript%3E"])(
    "URL が %s の場合、保存した値を使い、書き換えないこと",
    (search) => {
      expect(applied("dark", search)).toStrictEqual({
        dataset: { theme: "dark", themeSetting: "dark" },
        saved: "dark",
      });
    },
  );
});

describe("themeScript", () => {
  describe("読み込んだページ", () => {
    const root = document.documentElement;
    const originalUrl = location.href;
    const added: [EventTarget, string, EventListenerOrEventListenerObject][] = [];

    /** script が足すイベントの受け口を、テストの後に外せるように控える */
    const record = (target: EventTarget) => {
      const add = target.addEventListener.bind(target);
      vi.spyOn(target, "addEventListener").mockImplementation((type, listener) => {
        if (listener) added.push([target, type, listener]);
        add(type, listener);
      });
    };

    const run = (url = "") => {
      if (url) history.replaceState(null, "", `${location.origin}${url}`);
      record(window);
      record(root);
      const script = document.createElement("script");
      script.textContent = themeScript();
      document.head.append(script);
      script.remove();
    };

    const restorePage = () =>
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    const blockWrite = () =>
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      for (const [target, type, listener] of added.splice(0)) {
        target.removeEventListener(type, listener);
      }
      history.replaceState(null, "", originalUrl);
      localStorage.removeItem("fd-theme");
      delete root.dataset["theme"];
      delete root.dataset["themeSetting"];
    });

    it("文字列だけで動き、値を当てること", () => {
      localStorage.setItem("fd-theme", "dark");
      run();
      expect(root.dataset["theme"]).toBe("dark");
    });

    it("戻る操作で復元した場合、ほかのページで保存した値を当て直し、イベントを送ること", () => {
      localStorage.setItem("fd-theme", "light");
      run();
      let count = 0;
      root.addEventListener(THEME_CHANGE, () => count++);
      localStorage.setItem("fd-theme", "dark");
      restorePage();
      expect([root.dataset["theme"], count]).toStrictEqual(["dark", 1]);
    });

    it("URL の theme が %64ark の場合、値を保存し、URL から除くこと", () => {
      run("/a?x=1&theme=%64ark#h");
      expect([
        localStorage.getItem("fd-theme"),
        location.pathname + location.search + location.hash,
      ]).toStrictEqual(["dark", "/a?x=1#h"]);
    });

    it("theme が複数あり先頭が使える場合、先頭の値を保存し、theme を全て除くこと", () => {
      run("/a?theme=dark&theme=sepia&x=1&theme=light");
      expect([localStorage.getItem("fd-theme"), location.search]).toStrictEqual(["dark", "?x=1"]);
    });

    it("theme が複数あり先頭が使えない場合、値を使わず、URL を変えないこと", () => {
      run("/a?theme=sepia&theme=dark");
      expect([localStorage.getItem("fd-theme"), location.search]).toStrictEqual([
        null,
        "?theme=sepia&theme=dark",
      ]);
    });

    it("パスが // で始まる場合も、URL から theme を除くこと", () => {
      run("//x?theme=dark");
      expect([location.pathname, location.search]).toStrictEqual(["//x", ""]);
    });

    it.each([
      ["保存した値があり", "light"],
      ["保存した値がなく", undefined],
    ])("%s、URL の値を保存できない場合、戻る操作で復元しても URL の値を残すこと", (_, stored) => {
      if (stored) localStorage.setItem("fd-theme", stored);
      blockWrite();
      run("/a?theme=dark");
      restorePage();
      expect(root.dataset["theme"]).toBe("dark");
    });

    it("メニューで選んだ値を保存できない場合、戻る操作で復元しても選んだ値を残すこと", () => {
      localStorage.setItem("fd-theme", "light");
      run();
      blockWrite();
      changeTheme(root, () => localStorage, "dark");
      restorePage();
      expect(root.dataset["theme"]).toBe("dark");
    });

    const currentUrl = () => location.pathname + location.search + location.hash;

    const choose = () => changeTheme(root, () => localStorage, "light");

    it("URL の値の保存に失敗した後、選び直して保存できた場合、URL から theme を除くこと", () => {
      const write = blockWrite();
      run("/a?x=1&theme=dark#h");
      write.mockRestore();
      choose();
      expect(currentUrl()).toBe("/a?x=1#h");
    });

    it("URL の値の保存に失敗した後、選び直した値も保存できない場合、URL を変えないこと", () => {
      blockWrite();
      run("/a?x=1&theme=dark#h");
      choose();
      expect(currentUrl()).toBe("/a?x=1&theme=dark#h");
    });

    it("theme が使えない URL で、選んだ値の保存が失敗の後に成功した場合、URL を変えないこと", () => {
      run("/a?theme=sepia");
      const write = blockWrite();
      choose();
      write.mockRestore();
      choose();
      expect(currentUrl()).toBe("/a?theme=sepia");
    });

    it("強制色の開始と解除で data-theme を付け直し、イベントを送ること", () => {
      const forced = Object.assign(new EventTarget(), { matches: false });
      vi.stubGlobal("matchMedia", () => forced);
      localStorage.setItem("fd-theme", "dark");
      run();
      const seen: (string | undefined)[] = [];
      const listener = () => seen.push(root.dataset["theme"]);
      root.addEventListener(THEME_CHANGE, listener);
      for (const matches of [true, false]) {
        forced.matches = matches;
        forced.dispatchEvent(new Event("change"));
      }
      expect(seen).toStrictEqual([undefined, "dark"]);
      expect(root.dataset["themeSetting"]).toBe("dark");
    });
  });
});

describe("強制色の間", () => {
  afterEach(() => void vi.unstubAllGlobals());

  const force = () => vi.stubGlobal("matchMedia", () => ({ matches: true }));

  it("保存した値が dark の場合、data-theme を書かず、data-theme-setting に書くこと", () => {
    force();
    expect(applied("dark").dataset).toStrictEqual({ themeSetting: "dark" });
  });

  it("値を選んだ場合、data-theme を書かず、保存すること", () => {
    force();
    const store = memory();
    const element = document.createElement("div");
    changeTheme(element, () => store, "dark");
    expect([
      element.dataset["theme"],
      element.dataset["themeSetting"],
      store.items.get("fd-theme"),
    ]).toStrictEqual([undefined, "dark", "dark"]);
  });

  it("matchMedia の無い環境では、例外を出さず、data-theme を書くこと", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(applied("dark").dataset).toStrictEqual({ theme: "dark", themeSetting: "dark" });
  });
});

describe("changeTheme", () => {
  function target() {
    const element = document.createElement("div");
    let count = 0;
    element.addEventListener(THEME_CHANGE, () => count++);
    return { element, count: () => count };
  }

  it("値を当てて保存し、イベントを送ること。auto も保存し、data-theme を消すこと", () => {
    const store = memory();
    const { element, count } = target();
    changeTheme(element, () => store, "dark");
    expect([element.dataset["theme"], store.items.get("fd-theme")]).toStrictEqual(["dark", "dark"]);
    changeTheme(element, () => store, "auto");
    expect([element.dataset["theme"], store.items.get("fd-theme")]).toStrictEqual([
      undefined,
      "auto",
    ]);
    expect(readThemeChoice(element)).toBe("auto");
    expect(count()).toBe(2);
  });

  it("保存できない端末でも、開いているページに当てること", () => {
    const { element } = target();
    changeTheme(element, blocked, "light");
    expect(element.dataset["theme"]).toBe("light");
  });
});

describe("parseThemeChoice", () => {
  it("決めた値のほかは undefined を返すこと", () => {
    expect([undefined, null, "", "Dark", 1].map(parseThemeChoice)).toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("withThemeParam", () => {
  it.each([
    ["https://a.test/code/", "https://a.test/code/?theme=dark"],
    [
      "https://a.test/code/?runtimes=node&sample=a%20b#L1?x",
      "https://a.test/code/?runtimes=node&sample=a%20b&theme=dark#L1?x",
    ],
    ["https://a.test/?theme=light&x=1", "https://a.test/?x=1&theme=dark"],
    ["https://a.test/?themes=1#theme=light", "https://a.test/?themes=1&theme=dark#theme=light"],
    ["https://a.test/?%74heme=light", "https://a.test/?theme=dark"],
    ["https://a.test/?theme=%64ark", "https://a.test/?theme=dark"],
    ["https://a.test/??theme=light", "https://a.test/??theme=light&theme=dark"],
  ])("%s に値を付けても、ほかの引数とハッシュを変えないこと", (url, expected) => {
    expect(withThemeParam(url, "dark")).toBe(expected);
  });

  it("まだ選んでいない場合、URL を変えないこと", () => {
    expect(withThemeParam("https://a.test/?x=1#y", undefined)).toBe("https://a.test/?x=1#y");
  });
});

describe("withoutThemeParam", () => {
  it.each([
    ["", ""],
    ["?theme=dark", ""],
    ["?a=x%20y&theme=auto&b", "?a=x%20y&b"],
    ["?theme=dark&theme=sepia&theme=&theme", ""],
    ["?theme=%64ark", ""],
    ["?%74heme=light&x=%20", "?x=%20"],
    ["??theme=dark", "??theme=dark"],
    ["?themes=1", "?themes=1"],
    ["?x=%&theme=dark", "?x=%"],
  ])("%s は %s になること", (search, expected) => {
    expect(withoutThemeParam(search)).toBe(expected);
  });
});
