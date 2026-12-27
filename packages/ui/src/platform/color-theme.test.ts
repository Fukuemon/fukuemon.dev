import { describe, expect, it } from "vite-plus/test";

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
  it("文字列だけで動き、値を当てること", () => {
    const root = document.documentElement;
    localStorage.setItem("fd-theme", "dark");
    try {
      const script = document.createElement("script");
      script.textContent = themeScript();
      document.head.append(script);
      script.remove();
      expect(root.dataset["theme"]).toBe("dark");
    } finally {
      localStorage.removeItem("fd-theme");
      delete root.dataset["theme"];
      delete root.dataset["themeSetting"];
    }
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
    ["?theme=sepia", "?theme=sepia"],
  ])("%s は %s になること", (search, expected) => {
    expect(withoutThemeParam(search)).toBe(expected);
  });
});
