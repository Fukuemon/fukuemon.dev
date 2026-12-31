import { describe, expect, it } from "vitest";

import { reactViteProject } from "../samples/react-vite";
import { parseRecord, restoreLock } from "./restore-lock.logic";

const sample = reactViteProject.files;
const lock = sample["package-lock.json"];
const { "package-lock.json": _, ...withoutLock } = sample;

const withManifest = (change: (manifest: Record<string, unknown>) => void) => {
  const manifest: Record<string, unknown> = { ...parseRecord(sample["package.json"]) };
  change(manifest);
  return { ...withoutLock, "package.json": JSON.stringify(manifest) };
};

describe("足りない package-lock.json を足す", () => {
  it("依存がサンプルと同じなら、編集を変えずにサンプルの lock を足す", () => {
    const files = { ...withoutLock, "src/App.jsx": "// edited" };
    expect(restoreLock(files, sample)).toStrictEqual({ ...files, "package-lock.json": lock });
  });

  it("lock があるときは、そのままにする", () => {
    const files = { ...sample, "package-lock.json": "{}" };
    expect(restoreLock(files, sample)).toBe(files);
  });

  it("package-lock.json がディレクトリのときは、足さない", () => {
    const files = { ...withoutLock, "package-lock.json/a.txt": "" };
    expect(restoreLock(files, sample)).toBe(files);
  });

  it("サンプルに lock が無いときは、足さない", () => {
    expect(restoreLock(withoutLock, withoutLock)).toBe(withoutLock);
  });

  it.each([
    [
      "依存が違う",
      withManifest((manifest) => {
        manifest["dependencies"] = { react: "19.3.1" };
      }),
    ],
    [
      "overrides がある",
      withManifest((manifest) => {
        manifest["overrides"] = {};
      }),
    ],
    [
      "workspaces がある",
      withManifest((manifest) => {
        manifest["workspaces"] = [];
      }),
    ],
    ["package.json が壊れている", { ...withoutLock, "package.json": "{" }],
    ["package.json が無い", {}],
  ])("%s ときは、足さない", (_name, files) => {
    expect(restoreLock(files, sample)).toBe(files);
  });
});
