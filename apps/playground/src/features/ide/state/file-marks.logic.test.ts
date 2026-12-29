import type { FileEntry } from "@fukuemon/node-runtime";
import { describe, expect, it } from "vitest";

import { fileStates, pathsToRead } from "./file-marks.logic";
import { projectEntries } from "./tree.logic";

const BASE = { "index.js": "a\nb\n", "src/app.js": "x", "package-lock.json": "{}" };

const states = (
  current: Record<string, string>,
  { unsaved = [], entries }: { unsaved?: readonly string[]; entries?: readonly FileEntry[] } = {},
) =>
  Object.fromEntries(
    fileStates(
      BASE,
      entries ?? projectEntries(current),
      new Map(Object.entries(current)),
      new Set(unsaved),
    ),
  );

describe("fileStates", () => {
  it("元と同じ中身と、改行の違いだけのファイルには印を付けない", () => {
    expect(states({ ...BASE, "index.js": "a\r\nb\r\n" })).toEqual({});
  });

  it("中身を変えると変更の印を付け、ディレクトリにまとめる", () => {
    expect(states({ ...BASE, "src/app.js": "y" })).toEqual({
      "src/app.js": { unsaved: false, change: "change" },
      src: { unsaved: false, change: "inner" },
    });
  });

  it("元に無いパスは、名前を変えた先や移した先も新規にし、消しただけのディレクトリには付けない", () => {
    expect(states({ "index.js": BASE["index.js"], "lib/app.js": "x" })).toEqual({
      "lib/app.js": { unsaved: false, change: "add" },
      lib: { unsaved: false, change: "inner" },
    });
  });

  it("元にある別のファイルの名前に変えると、その元の中身と比べる", () => {
    expect(states({ "src/app.js": BASE["index.js"] })["src/app.js"]?.change).toBe("change");
  });

  it("保存しないディレクトリの下と package-lock.json には、何も付けない", () => {
    expect(
      states(
        { ...BASE, "dist/out.js": "1", "package-lock.json": "changed" },
        { unsaved: ["dist/out.js", "package-lock.json"] },
      ),
    ).toEqual({});
  });

  it("保存しないファイルには未保存を付けず、新規の印は付ける", () => {
    expect(states({ ...BASE, ".env": "K=1" }, { unsaved: [".env"] })).toEqual({
      ".env": { unsaved: false, change: "add" },
    });
  });

  it("パスの規則に合わないファイルには未保存を付けず、親にも出さない", () => {
    expect(states({ ...BASE, "lib/a\\b.js": "1" }, { unsaved: ["lib/a\\b.js"] })).toEqual({
      "lib/a\\b.js": { unsaved: false, change: "add" },
      lib: { unsaved: false, change: "inner" },
    });
  });

  it("中身が保存されないファイル（一覧では file のリンクなど）には未保存を付けず、親にも出さない", () => {
    const paths = ["link/a.js", "src/a.js"];
    const marks = fileStates(
      {},
      paths.map((path) => ({ path, kind: "file" })),
      new Map(),
      new Set(paths),
      new Set(["link/a.js"]),
    );

    expect(Object.fromEntries(marks)).toStrictEqual({
      "link/a.js": { unsaved: false, change: "add" },
      link: { unsaved: false, change: "inner" },
      "src/a.js": { unsaved: true, change: "add" },
      src: { unsaved: true, change: "inner" },
    });
  });

  it("未保存のディレクトリのパスは、下のファイルに当たる", () => {
    expect(states(BASE, { unsaved: ["src"] })).toEqual({
      "src/app.js": { unsaved: true, change: undefined },
      src: { unsaved: true, change: undefined },
    });
  });

  it("中にファイルの無いディレクトリには付けない", () => {
    expect(
      states(BASE, {
        unsaved: ["empty"],
        entries: [...projectEntries(BASE), { path: "empty", kind: "directory" }],
      }),
    ).toEqual({});
  });
});

describe("pathsToRead", () => {
  it("元にあり一覧に残るファイルだけを返し、増えたファイルは読まない", () => {
    expect(pathsToRead(BASE, projectEntries({ "index.js": "", "new.js": "" }))).toEqual([
      "index.js",
    ]);
  });
});
