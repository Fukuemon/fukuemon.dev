import { describe, expect, it } from "vitest";

import { hasRetiredPackage, isInstallUpToDate } from "./install-skip.logic";

describe("hasRetiredPackage", () => {
  const directory = (path: string) => ({ path, kind: "directory" as const });

  it.each(["node_modules/.vite-h249duU5", "node_modules/@scope/.name-Ab12cD34"])(
    "%s があれば、退避先があるとする",
    (path) => {
      expect(hasRetiredPackage([directory("node_modules"), directory(path)])).toBe(true);
    },
  );

  it("npm が作るほかの隠しの項目と、普通のパッケージには当たらない", () => {
    const entries = [
      "node_modules/.bin",
      "node_modules/.vite",
      "node_modules/.vite-temp",
      "node_modules/@scope",
      "node_modules/@scope/name",
      "node_modules/lodash-abcdefgh",
      "src/.name-Ab12cD34",
    ].map(directory);
    const files = ["node_modules/.package-lock.json", "node_modules/.name-Ab12cD34"].map(
      (path) => ({ path, kind: "file" as const }),
    );
    expect(hasRetiredPackage([...entries, ...files])).toBe(false);
  });
});

const entry = { version: "1.0.0", integrity: "sha512-a" };
const manifest = { dependencies: { a: "1.0.0" } };
const packages = {
  "": { name: "demo", dependencies: { a: "1.0.0" } },
  "node_modules/a": entry,
  "node_modules/a-win32": { version: "1.0.0", optional: true },
};
const installed = { "node_modules/a": { integrity: "sha512-a", version: "1.0.0" } };

const inputs = (
  overrides: { manifest?: unknown; packages?: unknown; installed?: unknown } = {},
) => ({
  packageJson: JSON.stringify(overrides.manifest ?? manifest),
  lock: JSON.stringify({ lockfileVersion: 3, packages: overrides.packages ?? packages }),
  installedLock: JSON.stringify({ packages: overrides.installed ?? installed }),
});

describe("isInstallUpToDate", () => {
  it("入っていない optional とキーの順の違いは、一致とする", () => {
    expect(isInstallUpToDate(inputs())).toBe(true);
  });

  it.each([
    [
      "入っている版が違う",
      inputs({ installed: { "node_modules/a": { ...entry, version: "2.0.0" } } }),
    ],
    [
      "lock に無いパッケージが入っている",
      inputs({ installed: { ...installed, "node_modules/b": entry } }),
    ],
    [
      "optional でないパッケージが入っていない",
      inputs({ packages: { ...packages, "node_modules/b": entry } }),
    ],
    [
      "package.json だけに依存を足した",
      inputs({ manifest: { dependencies: { a: "1.0.0", b: "1.0.0" } } }),
    ],
    [
      "package.json だけに devDependencies を足した",
      inputs({ manifest: { ...manifest, devDependencies: { b: "1.0.0" } } }),
    ],
    ['lock に "" の項目が無い', inputs({ packages: installed })],
    ["lock の packages が無い", { ...inputs(), lock: "{}" }],
    ["package.json が無い", { ...inputs(), packageJson: undefined }],
    ["lock が無い", { ...inputs(), lock: undefined }],
    ["入っている依存の記録が無い", { ...inputs(), installedLock: undefined }],
    ["lock が壊れている", { ...inputs(), lock: "{" }],
    [
      "package.json に overrides がある",
      inputs({ manifest: { ...manifest, overrides: { a: "1.0.0" } } }),
    ],
    ["package.json に workspaces がある", inputs({ manifest: { ...manifest, workspaces: ["a"] } })],
    [
      "package.json だけに optionalDependencies を足した",
      inputs({ manifest: { ...manifest, optionalDependencies: { b: "1.0.0" } } }),
    ],
    [
      "package.json だけに peerDependencies を足した",
      inputs({ manifest: { ...manifest, peerDependencies: { b: "1.0.0" } } }),
    ],
    [
      "配列の値が違う",
      inputs({
        packages: { ...packages, "node_modules/a": { ...entry, os: ["darwin"] } },
        installed: { "node_modules/a": { ...entry, os: ["linux"] } },
      }),
    ],
    [
      "lock の項目にだけキーがある",
      inputs({ packages: { ...packages, "node_modules/a": { ...entry, dev: true } } }),
    ],
    [
      "optional が true でないパッケージが入っていない",
      inputs({ packages: { ...packages, "node_modules/b": { version: "1.0.0", optional: 1 } } }),
    ],
    [
      "lock に無い __proto__ が入っている依存の記録にある",
      {
        ...inputs(),
        // constraint: オブジェクトのリテラルの __proto__ はキーにならないので、JSON の文字列で書く
        installedLock:
          '{"packages":{"__proto__":{},"node_modules/a":{"version":"1.0.0","integrity":"sha512-a"}}}',
      },
    ],
  ])("%s ときは、一致としない", (_, input) => {
    expect(isInstallUpToDate(input)).toBe(false);
  });
});
