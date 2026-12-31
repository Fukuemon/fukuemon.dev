import {
  BOOT_STAGE_MESSAGES,
  INSTALL_HINT,
  INSTALL_SKIPPED_HINT,
  SCREEN_LOADING_HINT,
  SERVER_STARTING_HINT,
  STARTUP_STEPS,
  WAITING_RUN_HINT,
} from "../session/messages.logic";
import type { Startup } from "../session/session-state.logic";

/** 段階の番号（0 から）。 */
export const STEP = { boot: 0, packages: 1, server: 2 } as const;

/** 起動の段階の 1 つの状態。done は終わり、current は進行中、failed は失敗、todo はまだである。 */
export type StepState = "done" | "current" | "failed" | "todo";

/** 起動の段階の 1 つ。hint は段階の下の小さい文である。 */
export type Step = { label: string; state: StepState; hint?: string | undefined };

/** 起動の進みと失敗から、3 つの段階を作る。failedAt は失敗した段階の番号（0 から）で、listening はサーバーが待ち受けているかである。 */
export function startupSteps(
  startup: Startup,
  { failedAt, listening = false }: { failedAt?: number | undefined; listening?: boolean } = {},
): Step[] {
  const reached = reachedStep(startup);
  const failed = failedAt ?? (startup.kind === "install-failed" ? STEP.packages : undefined);
  const stateOf = (index: number): StepState => {
    if (index === failed) return "failed";
    if (index < (failed ?? reached)) return "done";
    if (index === reached && failed === undefined && startup.kind !== "waiting-run")
      return "current";
    return "todo";
  };
  const hintOf = (index: number, state: StepState): string | undefined => {
    if (index === STEP.packages && state === "done" && "skipped" in startup && startup.skipped) {
      return INSTALL_SKIPPED_HINT;
    }
    if (index === STEP.server && startup.kind === "waiting-run") return WAITING_RUN_HINT;
    if (state !== "current") return undefined;
    if (index === STEP.boot) {
      return startup.kind === "installing" && startup.stage
        ? BOOT_STAGE_MESSAGES[startup.stage]
        : undefined;
    }
    if (index === STEP.packages) return INSTALL_HINT;
    return listening ? SCREEN_LOADING_HINT : SERVER_STARTING_HINT;
  };
  return STARTUP_STEPS.map((label, index) => {
    const state = stateOf(index);
    return { label, state, hint: hintOf(index, state) };
  });
}

/** 今いる段階の番号（0 から）。 */
function reachedStep(startup: Startup) {
  if (startup.kind === "idle") return STEP.boot;
  if (startup.kind === "installing") return startup.booted ? STEP.packages : STEP.boot;
  if (startup.kind === "install-failed") return STEP.packages;
  return STEP.server;
}
