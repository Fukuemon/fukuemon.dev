// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LicensesView } from "./LicensesView.container";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const manifest = {
  schemaVersion: 1,
  materialId: "hono",
  unkernelVersion: "1.0.0",
  notice: { os: "a/NOTICE.md", nm: "b/NOTICE.md", kernel: "c/NOTICE.md" },
  sbom: { os: "a/sbom.json", nm: "b/sbom.json", kernel: "c/sbom.json" },
};

describe("LicensesView", () => {
  let container: HTMLDivElement;
  let root: Root;
  const fetch = vi.fn<() => Promise<Response>>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetch);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    fetch.mockReset();
  });

  const show = (material: string | null) =>
    act(async () => root.render(<LicensesView material={material} />));
  const testIds = () =>
    [...container.querySelectorAll("[data-testid^=playground-licenses-]")].map((element) =>
      element.getAttribute("data-testid")?.replace("playground-licenses-", ""),
    );

  it("教材の指定が無いときは、読み込まずにサンプルの一覧を出す", async () => {
    await show(null);
    expect(testIds()).toStrictEqual([
      "sample-react-vite",
      "sample-react-hono",
      "sample-hono",
      "sample-node-http",
      "alpine-source",
      "list",
    ]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("形に合わない指定は読み込まず、値を画面に出さない", async () => {
    await show("../bad");
    expect(testIds()).toStrictEqual(["not-found", "samples", "list"]);
    expect(container.textContent).not.toContain("../bad");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("読み込み中は、待ちの表示を出す", async () => {
    fetch.mockReturnValue(new Promise(() => {}));
    await show("hono");
    expect(container.querySelector("output")?.textContent).toContain("読み込んでいます");
  });

  it("読み込めたときは、8 件のリンクを新しいタブで開く形で出す", async () => {
    fetch.mockResolvedValue(Response.json(manifest));
    await show("hono");
    const links = [...container.querySelectorAll<HTMLAnchorElement>("a[target=_blank]")];
    expect(links).toHaveLength(8);
    expect(links.every((link) => link.rel === "noopener noreferrer")).toBe(true);
  });

  it("404 のときは、見つからない案内を出す", async () => {
    fetch.mockResolvedValue(new Response("", { status: 404 }));
    await show("hono");
    expect(testIds()).toStrictEqual(["not-found", "samples", "list"]);
  });

  it("読み込めなかったときは、再読み込みボタンを出す", async () => {
    fetch.mockRejectedValue(new TypeError("offline"));
    await show("hono");
    expect(testIds()).toStrictEqual(["load-failed", "retry", "samples", "list"]);
  });
});
