import { describe, expect, it } from "vitest";

import { isInstallUpToDate } from "./install-skip.logic";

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
  ])("%s ときは、一致としない", (_, input) => {
    expect(isInstallUpToDate(input)).toBe(false);
  });
});
