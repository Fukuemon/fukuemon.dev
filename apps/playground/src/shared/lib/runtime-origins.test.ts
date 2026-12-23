import { afterEach, describe, expect, it, vi } from "vitest";

const load = async (env: { dev: boolean; target?: string; shell?: string; preview?: string }) => {
  vi.resetModules();
  vi.stubEnv("DEV", env.dev);
  vi.stubEnv("VITE_DEPLOY_TARGET", env.target ?? "");
  vi.stubEnv("VITE_SHELL_ORIGIN", env.shell ?? "");
  vi.stubEnv("VITE_PREVIEW_ORIGIN", env.preview ?? "");
  const { SHELL_ORIGIN, PREVIEW_ORIGIN } = await import("./runtime-origins");
  return [SHELL_ORIGIN, PREVIEW_ORIGIN];
};

const DEFAULTS = ["https://dev-shell.fukuemon.dev", "https://dev-preview.fukuemon.dev"];
const OVERRIDES = { shell: "https://localhost:8791", preview: "https://localhost:8792" };

describe("SHELL_ORIGIN と PREVIEW_ORIGIN", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("本番のビルドでは、環境変数があっても本番の origin にする", async () => {
    expect(await load({ dev: false, ...OVERRIDES })).toEqual([
      "https://shell.fukuemon.dev",
      "https://preview.fukuemon.dev",
    ]);
  });

  it.each([{ dev: true }, { dev: false, target: "dev" }])(
    "%j で環境変数が無いとき、dev の origin にする",
    async (env) => {
      expect(await load(env)).toEqual(DEFAULTS);
    },
  );

  it.each([{ dev: true }, { dev: false, target: "dev" }])(
    "%j では、環境変数の origin を採る",
    async (env) => {
      expect(await load({ ...env, ...OVERRIDES })).toEqual([OVERRIDES.shell, OVERRIDES.preview]);
    },
  );

  it.each([
    "https://localhost:8791/",
    "https://localhost:8791/images",
    "https://localhost:8791\n",
    "ftp://localhost:8791",
    "localhost:8791",
  ])("不正な origin %j は、どちらの環境変数でも拒否する", async (invalid) => {
    await expect(load({ dev: true, shell: invalid })).rejects.toThrow("VITE_SHELL_ORIGIN");
    await expect(load({ dev: true, preview: invalid })).rejects.toThrow("VITE_PREVIEW_ORIGIN");
  });
});
