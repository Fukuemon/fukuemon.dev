import { describe, expect, it } from "vitest";

import {
  INSTALL_HINT,
  INSTALL_SKIPPED_HINT,
  SCREEN_LOADING_HINT,
  SERVER_STARTING_HINT,
  WAITING_RUN_HINT,
} from "../session/messages.logic";
import type { Startup } from "../session/session-state.logic";
import { startupSteps } from "./startup-steps.logic";

const summary = (startup: Startup, options?: Parameters<typeof startupSteps>[1]) =>
  startupSteps(startup, options).map(({ state, hint }) => [state, hint]);

describe("startupSteps", () => {
  it("実行環境の起動の前と途中は 1 が進行中で、段階の文を添える", () => {
    expect(summary({ kind: "installing", autoStart: true, stage: "disk" })).toStrictEqual([
      ["current", "ディスクを取得しています。"],
      ["todo", undefined],
      ["todo", undefined],
    ]);
  });

  it("起動が済むと 1 に印が付き、2 が進行中になる", () => {
    expect(summary({ kind: "installing", autoStart: true, booted: true })).toStrictEqual([
      ["done", undefined],
      ["current", INSTALL_HINT],
      ["todo", undefined],
    ]);
  });

  it("npm install を省いて実行を待つ間は、2 まで印が付いて止まる", () => {
    expect(summary({ kind: "waiting-run", skipped: true })).toStrictEqual([
      ["done", undefined],
      ["done", INSTALL_SKIPPED_HINT],
      ["todo", WAITING_RUN_HINT],
    ]);
  });

  it("3 の文は、待ち受ける前と後で分ける", () => {
    expect([
      summary({ kind: "started" })[2],
      summary({ kind: "started" }, { listening: true })[2],
    ]).toStrictEqual([
      ["current", SERVER_STARTING_HINT],
      ["current", SCREEN_LOADING_HINT],
    ]);
  });

  it.each([
    [0, ["failed", "todo", "todo"]],
    [1, ["done", "failed", "todo"]],
    [2, ["done", "done", "failed"]],
  ])("%i 番の失敗は、その段階に失敗の印を付ける", (failedAt, states) => {
    expect(startupSteps({ kind: "started" }, { failedAt }).map((step) => step.state)).toStrictEqual(
      states,
    );
  });

  it("npm install の失敗は 2 に失敗の印を付ける", () => {
    expect(startupSteps({ kind: "install-failed" }).map((step) => step.state)).toStrictEqual([
      "done",
      "failed",
      "todo",
    ]);
  });
});
