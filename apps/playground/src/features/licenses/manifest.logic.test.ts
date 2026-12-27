import { describe, expect, it } from "vitest";

import { isMaterialId, licenseLinks } from "./manifest.logic";

const manifest = {
  schemaVersion: 1,
  materialId: "react-vite",
  unkernelVersion: "0.3.0-261211-8c60aa6",
  notice: {
    os: "os/node/node-24.24.0-r0-8d5b4979/NOTICE.md",
    nm: "nm/react-vite/5bd34eb1-00b5e698/NOTICE.md",
    kernel: "kernel/0.3.0-261211-8c60aa6/NOTICE.md",
  },
  sbom: {
    os: "os/node/node-24.24.0-r0-8d5b4979/sbom.json",
    nm: "nm/react-vite/5bd34eb1-00b5e698/sbom.json",
    kernel: "kernel/0.3.0-261211-8c60aa6/sbom.json",
  },
};

describe("isMaterialId", () => {
  it.each(["react-vite", "article-elements-playground-node-db.node-pg"])("%s を受ける", (id) => {
    expect(isMaterialId(id)).toBe(true);
  });

  it.each(["", "..", "../bad", "a..b", "a/b", ".a", "a b", "a%2e"])("%j を拒む", (id) => {
    expect(isMaterialId(id)).toBe(false);
  });
});

describe("licenseLinks", () => {
  it("イメージごとの NOTICE.md と sbom.json と、ソースの 8 件を順に返す", () => {
    const links = licenseLinks(manifest, "react-vite", "https://shell.example");
    expect(links?.map((link) => link.href)).toStrictEqual([
      `https://shell.example/images/${manifest.notice.os}`,
      `https://shell.example/images/${manifest.sbom.os}`,
      `https://shell.example/images/${manifest.notice.nm}`,
      `https://shell.example/images/${manifest.sbom.nm}`,
      `https://shell.example/images/${manifest.notice.kernel}`,
      `https://shell.example/images/${manifest.sbom.kernel}`,
      "https://github.com/pithings/unkernel/tree/v0.3.0-261211-8c60aa6",
      "https://gitlab.alpinelinux.org/alpine/aports",
    ]);
  });

  it("8 件の構成要素の名前を、画面仕様書の表の名前にする", () => {
    const links = licenseLinks(manifest, "react-vite", "https://shell.example");
    expect(links?.map((link) => link.elementName)).toStrictEqual([
      "「OS の NOTICE.md」リンク",
      "「OS の sbom.json」リンク",
      "「node_modules の NOTICE.md」リンク",
      "「node_modules の sbom.json」リンク",
      "「カーネルの NOTICE.md」リンク",
      "「カーネルの sbom.json」リンク",
      "「unkernel のソース」リンク",
      "「Alpine のソース」リンク",
    ]);
  });

  it.each([
    ["別の教材の JSON", { ...manifest, materialId: "hono" }],
    ["版が違う形", { ...manifest, schemaVersion: 2 }],
    ["版がパスを抜ける", { ...manifest, unkernelVersion: "../x" }],
    ["パスが上へ抜ける", { ...manifest, notice: { ...manifest.notice, os: "os/../../NOTICE.md" } }],
    ["絶対パス", { ...manifest, sbom: { ...manifest.sbom, nm: "/nm/react-vite/x/sbom.json" } }],
    [
      "別の origin",
      { ...manifest, sbom: { ...manifest.sbom, nm: "https://evil.example/sbom.json" } },
    ],
    ["ファイル名が違う", { ...manifest, notice: { ...manifest.notice, nm: "nm/a/b/other.md" } }],
    ["オブジェクトでない", null],
  ])("%s は受けない", (_, value) => {
    expect(licenseLinks(value, "react-vite", "https://shell.example")).toBeUndefined();
  });
});
