import { afterEach, describe, expect, it, vi } from "vitest";

import { loadLicenseLinks } from "./manifest.adapter";

const manifest = {
  schemaVersion: 1,
  materialId: "hono",
  unkernelVersion: "1.0.0",
  notice: { os: "a/NOTICE.md", nm: "b/NOTICE.md", kernel: "c/NOTICE.md" },
  sbom: { os: "a/sbom.json", nm: "b/sbom.json", kernel: "c/sbom.json" },
};

const respond = (response: () => Promise<Response>) => {
  const fetch = vi.fn(response);
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("loadLicenseLinks", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("起点 JSON を読み、リンクを返す", async () => {
    const fetch = respond(async () => Response.json(manifest));
    const load = await loadLicenseLinks("hono");
    expect(load.kind).toBe("found");
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/images\/node\/hono\.json$/));
  });

  it.each([
    ["404", async () => new Response("", { status: 404 }), "not-found"],
    ["500", async () => new Response("", { status: 500 }), "unavailable"],
    ["壊れた JSON", async () => new Response("{"), "unavailable"],
    ["形の違う JSON", async () => Response.json({}), "unavailable"],
    ["通信の失敗", () => Promise.reject(new TypeError("offline")), "unavailable"],
  ])("%s は %s にする", async (_, response, kind) => {
    respond(response);
    expect((await loadLicenseLinks("hono")).kind).toBe(kind);
  });
});
