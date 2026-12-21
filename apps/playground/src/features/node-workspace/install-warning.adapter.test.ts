import { describe, expect, it } from "vitest";

import { keySequence, pasteSequence } from "./terminal-keys.logic";
import {
  INSTALL_WARNING_KEY,
  createInstallWarning,
  createLineReader,
  isInstallCommand,
} from "./install-warning.adapter";

const ESC = "\u001B";

const iphone = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
  maxTouchPoints: 5,
  vendor: "Apple Computer, Inc.",
};
const desktop = {
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
  maxTouchPoints: 0,
  vendor: "Google Inc.",
};

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as Storage;
};

describe("isInstallCommand", () => {
  it.each([
    "npm i",
    "npm install react",
    "  npm   ci  ",
    "npm add hono",
    "npm create vite@latest my-app",
    "npm init vite my-app",
    "npm init -y my-app",
    "npx create-vite my-app",
    "pnpm add react",
    "yarn",
  ])("%s に当てる", (line) => {
    expect(isInstallCommand(line)).toBe(true);
  });

  it.each([
    "npm run dev",
    "npm init",
    "npm init -y",
    "npm info react",
    "npm",
    "",
    "ls",
    "echo npm install",
    "npminstall",
  ])("%s に当てない", (line) => {
    expect(isInstallCommand(line)).toBe(false);
  });
});

describe("createLineReader", () => {
  const read = (...inputs: string[]) => {
    const reader = createLineReader();
    return inputs.flatMap((input) => reader.read(input));
  };

  it("1 文字ずつの入力から、Enter の行を返す", () => {
    expect(read(..."npm i\r")).toEqual(["npm i"]);
    expect(read("npm i")).toEqual([]);
  });

  it("改行で区切った複数の行を返す", () => {
    expect(read("ls\rnpm ci\n")).toEqual(["ls", "npm ci"]);
  });

  it("Backspace でカーソルの前の文字を消す", () => {
    expect(read("npm iz\u007F\r", "npx\b\b\bls\r", "\u007F\r")).toEqual(["npm i", "ls", ""]);
  });

  it("左右の矢印でカーソルを動かし、その位置に挿入して消す", () => {
    expect(read(`np i${ESC}[D${ESC}[Dm${ESC}[C${ESC}[C${ESC}[C${ESC}[C\r`)).toEqual(["npm i"]);
    expect(read(`npm ix${ESC}[D${ESC}[3~\r`)).toEqual(["npm i"]);
    expect(read(`${ESC}[Dnpm i\r`)).toEqual(["npm i"]);
  });

  it("application cursor の矢印と、Home と End を読む", () => {
    expect(read(`pm i${ESC}OHn${ESC}OF\r`)).toEqual(["npm i"]);
    expect(read(`pm i${ESC}[Hn${ESC}[Fx\r`)).toEqual(["npm ix"]);
    expect(read(`pm i${ESC}[1~n${ESC}[4~x\r`)).toEqual(["npm ix"]);
    expect(read(`pm i${ESC}[7~n${ESC}[8~x\r`)).toEqual(["npm ix"]);
    expect(read(`npm ii${ESC}OD${ESC}[1D\u007F\r`)).toEqual(["npmii"]);
  });

  it("Ctrl+C と Ctrl+U で行を空にする", () => {
    expect(read("ls\u0003npm i\r")).toEqual(["npm i"]);
    expect(read("ls\u0015npm i\r")).toEqual(["npm i"]);
  });

  it.each([
    ["上の矢印", `${ESC}[A`],
    ["下の矢印", `${ESC}OB`],
    ["Tab", "\t"],
    ["Alt と組んだキー", `${ESC}b`],
    ["Ctrl と組んだ矢印", `${ESC}[1;5D`],
    ["ほかの制御の文字", "\u0001"],
  ])("%s の後の行は、Enter まで返さず、次の行から読む", (_name, sequence) => {
    expect(read(`npm i${sequence}\r`, "npm ci\r")).toEqual(["npm ci"]);
  });

  it("括弧付き貼り付けの印と、端末の応答を行に入れない", () => {
    expect(read(`${ESC}[200~npx create-vite${ESC}[201~${ESC}[1;1R${ESC}[?1;2c\r`)).toEqual([
      "npx create-vite",
    ]);
  });

  it("終わらないエスケープの列と、単独の Esc を捨てる", () => {
    expect(read(`npm i${ESC}`, "\r", `ls${ESC}[12`, "\r")).toEqual(["npm i", "ls"]);
    expect(read(`ls${ESC}O`, "\r")).toEqual(["ls"]);
  });

  it("補助のキーの行の Enter と、貼り付けの列で確定する", () => {
    expect(read("npm i", keySequence("Enter"))).toEqual(["npm i"]);
    expect(read(pasteSequence("npx create-vite my-app\n", true))).toEqual([
      "npx create-vite my-app",
    ]);
    expect(read(pasteSequence("ls\r\nnpm ci\n", false))).toEqual(["ls", "npm ci"]);
  });

  it("サロゲートペアの文字を 1 文字として消す", () => {
    expect(read("ls 😀\u007F\r")).toEqual(["ls "]);
  });
});

describe("createInstallWarning", () => {
  it("iOS で install のコマンドを打つと注意を出し、タブに出したことを置く", () => {
    const storage = memoryStorage();
    const warning = createInstallWarning({ device: iphone, storage: () => storage });
    const log = {};
    warning.read(log, "npx create-vite my-app");
    expect(warning.shown.getSnapshot()).toBe(false);
    warning.read(log, "\r");
    expect(warning.shown.getSnapshot()).toBe(true);
    expect(storage.getItem(INSTALL_WARNING_KEY)).toBe("1");
  });

  it("install でないコマンドでは出さない", () => {
    const warning = createInstallWarning({ device: iphone, storage: memoryStorage });
    warning.read({}, "npm run dev\r");
    expect(warning.shown.getSnapshot()).toBe(false);
  });

  it("消した後に、同じタブで 2 つ目の install のコマンドを打っても出し直さない", () => {
    const storage = memoryStorage();
    const warning = createInstallWarning({ device: iphone, storage: () => storage });
    const log = {};
    warning.read(log, "npm i\r");
    warning.dismiss();
    warning.read(log, "pnpm add react\r");
    expect(warning.shown.getSnapshot()).toBe(false);
  });

  it("同じタブで前のページが出したときは、出さない", () => {
    const storage = memoryStorage();
    storage.setItem(INSTALL_WARNING_KEY, "1");
    const warning = createInstallWarning({ device: iphone, storage: () => storage });
    warning.read({}, "npm i\r");
    expect(warning.shown.getSnapshot()).toBe(false);
  });

  it("iOS と iPadOS でない端末では、出さず、storage も読まない", () => {
    const warning = createInstallWarning({
      device: desktop,
      storage: () => {
        throw new Error("読まない");
      },
    });
    warning.read({}, "npm i\r");
    expect(warning.shown.getSnapshot()).toBe(false);
  });

  it("端末の情報が無いときは、出さない", () => {
    const warning = createInstallWarning({ device: undefined, storage: memoryStorage });
    warning.read({}, "npm i\r");
    expect(warning.shown.getSnapshot()).toBe(false);
  });

  it("ログの端末ごとに、打ちかけの行を分ける", () => {
    const warning = createInstallWarning({ device: iphone, storage: memoryStorage });
    warning.read({}, "npm");
    warning.read({}, " i\r");
    expect(warning.shown.getSnapshot()).toBe(false);
  });

  it.each([
    [
      "sessionStorage を取得できない",
      () => () => {
        throw new DOMException("denied", "SecurityError");
      },
    ],
    [
      "sessionStorage を読めない",
      () => {
        const storage = memoryStorage();
        storage.getItem = () => {
          throw new DOMException("denied", "SecurityError");
        };
        return () => storage;
      },
    ],
    [
      "sessionStorage に書き込めない",
      () => {
        const storage = memoryStorage();
        storage.setItem = () => {
          throw new DOMException("full", "QuotaExceededError");
        };
        return () => storage;
      },
    ],
  ])("%s ときは、例外を伝えず、そのページで 1 回だけ出す", (_name, makeStorage) => {
    const warning = createInstallWarning({ device: iphone, storage: makeStorage() });
    const log = {};
    expect(() => warning.read(log, "npm i\r")).not.toThrow();
    expect(warning.shown.getSnapshot()).toBe(true);
    warning.dismiss();
    expect(() => warning.read(log, "npx create-vite my-app\r")).not.toThrow();
    expect(warning.shown.getSnapshot()).toBe(false);
  });
});
