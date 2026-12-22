import type { BootOptions, NodeRuntime } from "@fukuemon/node-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../data/project/defaults";
import { createStore } from "../../shared/store/store";
import { LicenseLinks } from "./LicenseLinks.view";
import { BOOT_NOTICES, BOOT_STAGE_MESSAGES, waitingServerLabel } from "./messages.logic";
import { launch } from "./runtime-launch.adapter";
import type { SessionState, Startup } from "./session-state.logic";
import { StartupMessage } from "./StartupMessage.view";
import { ToolbarNotices } from "./ToolbarNotices.view";

/** 起動の Promise を解決しないで、起動の知らせを出せる状態。 */
function setup() {
  let options: BootOptions | undefined;
  let fail: (error: unknown) => void = () => undefined;
  const state = {
    project: nodeDefaultProject,
    reportsBoot: true,
    boot: (received: BootOptions) => {
      options = received;
      return new Promise<NodeRuntime>((_, reject) => {
        fail = reject;
      });
    },
    startup: createStore<Startup>({ kind: "installing", autoStart: true }),
    bootFailed: createStore(false),
    bootNotice: createStore(undefined),
  } as unknown as SessionState;
  const result = launch(state, {}, { autoStart: true, touched: false });
  return { state, result, options: () => options, fail: () => fail(new Error("boot")) };
}

describe("起動の段階と知らせ", () => {
  it("reportsBoot を渡さないときは、受け口を足さない", () => {
    let received: BootOptions | undefined;
    const state = {
      project: nodeDefaultProject,
      boot: (options: BootOptions) => {
        received = options;
        return new Promise<NodeRuntime>(() => undefined);
      },
      startup: createStore<Startup>({ kind: "installing", autoStart: true }),
      bootFailed: createStore(false),
      bootNotice: createStore(undefined),
    } as unknown as SessionState;
    void launch(state, {}, { autoStart: true, touched: false });
    expect(received).toStrictEqual({ files: {} });
  });

  it("段階と知らせを、今の実行環境の状態にする", async () => {
    const context = setup();
    context.options()?.onStage?.("disk");
    context.options()?.onStage?.("kernel");
    context.options()?.onNotice?.("not-persisted");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
      stage: "kernel",
    });
    expect(context.state.bootNotice.getSnapshot()).toBe("not-persisted");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    context.fail();
    await context.result;
    vi.restoreAllMocks();
  });

  it("起動し直した後は、前の実行環境の段階と知らせを反映しない", () => {
    const context = setup();
    context.state.current = {} as SessionState["current"];
    context.options()?.onStage?.("disk");
    context.options()?.onNotice?.("packages-reset");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
    });
    expect(context.state.bootNotice.getSnapshot()).toBeUndefined();
  });

  it("起動が失敗した後の段階と知らせは、反映しない", async () => {
    const context = setup();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    context.fail();
    await context.result;
    vi.restoreAllMocks();
    context.options()?.onStage?.("kernel");
    context.options()?.onNotice?.("not-persisted");
    expect(context.state.startup.getSnapshot()).toStrictEqual({
      kind: "installing",
      autoStart: true,
    });
    expect(context.state.bootNotice.getSnapshot()).toBeUndefined();
  });

  it.each(["disk", "kernel"] as const)("起動の進みに %s の段階を出す", (stage) => {
    const markup = renderToStaticMarkup(
      <StartupMessage startup={{ kind: "installing", autoStart: true, stage }} />,
    );
    expect(markup).toContain(BOOT_STAGE_MESSAGES[stage]);
    expect(markup).not.toContain("npm install");
  });

  it("段階を知らせた実行環境だけ、待ち受けるまで開発サーバーの起動中にする", () => {
    expect(waitingServerLabel({ kind: "started", staged: true })).toBe(
      "開発サーバーを起動しています",
    );
    expect(waitingServerLabel({ kind: "started" })).toBe("サーバーが待ち受けるのを待っています");
  });

  it.each(["packages-reset", "not-persisted", "not-persisted-browser"] as const)(
    "%s の知らせを出す",
    (bootNotice) => {
      const markup = renderToStaticMarkup(
        <ToolbarNotices
          bootNotice={bootNotice}
          className={undefined}
          commandFailed={false}
          installFailed={false}
          reloadNotice={undefined}
          resetFailed={false}
          restartReadFailed={false}
          versionChanged={false}
        />,
      );
      expect(markup).toContain(BOOT_NOTICES[bootNotice].title);
      expect(markup).toContain(BOOT_NOTICES[bootNotice].message);
    },
  );
});

describe("LicenseLinks", () => {
  it("省くと何も出さない", () => {
    expect(renderToStaticMarkup(<LicenseLinks />)).toBe("");
  });

  it("イメージごとの NOTICE.md と sbom.json と、ソースへのリンクを出す", () => {
    const markup = renderToStaticMarkup(
      <LicenseLinks
        licenses={{
          images: [{ name: "OS", noticeUrl: "/os/NOTICE.md", sbomUrl: "/os/sbom.json" }],
          unkernelSourceUrl: "https://example.com/unkernel",
          alpineSourceUrl: "https://example.com/alpine",
        }}
      />,
    );
    expect([...markup.matchAll(/href="([^"]+)"/g)].map(([, href]) => href)).toStrictEqual([
      "/os/NOTICE.md",
      "/os/sbom.json",
      "https://example.com/unkernel",
      "https://example.com/alpine",
    ]);
  });
});
