// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { createRuntimeBridge } from "@fukuemon/runtime-bridge";
import { createInProcessDatabase } from "@fukuemon/sql-runtime/testing";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  RESET_SCENARIOS,
  databaseEvents,
  failingClear,
  resetOutcome,
  settle,
  stubResetScreen,
  unstubResetScreen,
} from "../../../infrastructure/database/fake-reset-scenarios.adapter";
import { createStore } from "../../../shared/store/store";
import { fakeNodeSession } from "../session/fake-session.adapter";
import { createSessionDatabase } from "../session/launch/session-database.adapter";
import type { Startup } from "../session/session-state.logic";
import { ProjectSaveProvider } from "../state/useProjectSave";
import { Toolbar } from "./Toolbar.container";

const DB_BOOT_TIMEOUT_MS = 20_000;

beforeEach(stubResetScreen);

afterEach(() => {
  cleanup();
  unstubResetScreen();
});

const open = async (saved: boolean) => {
  let fake: ReturnType<typeof createInProcessDatabase> | undefined;
  const database = createSessionDatabase({
    project: {
      tool: "node",
      version: "v1",
      files: {},
      open: "index.js",
      start: [],
      database: true,
      initialSql: "create table t (id int)",
    },
    // constraint: 埋め込みの ID があるプロジェクトの DB だけを保存する
    embedId: saved ? "a/b" : undefined,
    createDatabase: (options) => {
      fake = createInProcessDatabase(options);
      return failingClear(fake);
    },
    bridge: createRuntimeBridge(),
  });
  if (!database || !fake) throw new Error("DB を作れない");
  await database.load();
  await settle();
  return { database, events: databaseEvents(fake, database.run, database.clear) };
};

const press = (id: string) => act(async () => fireEvent.click(screen.getByTestId(id)));

describe("Node の画面の「初期の状態に戻す」", { timeout: DB_BOOT_TIMEOUT_MS }, () => {
  it.each(RESET_SCENARIOS)("%s後", async (_, saved, operate, expected) => {
    const { database, events } = await open(saved);
    await operate(events);
    const session = fakeNodeSession({
      hasSaved: createStore(true),
      startup: createStore<Startup>({ kind: "started" }),
      databaseWritten: database.databaseWritten,
      inTransaction: database.inTransaction,
    });
    await act(async () => {
      render(
        <ToastProvider>
          <ProjectSaveProvider embedded={false} session={session}>
            <Toolbar
              embedded={false}
              narrow={false}
              onShowKeys={() => undefined}
              onShowLog={() => undefined}
              session={session}
              shortcutsRef={{ current: {} }}
            />
          </ProjectSaveProvider>
          <ToastViewport testIds={{ toast: "toast", undo: "undo" }} />
        </ToastProvider>,
      );
    });
    await press("playground-code-menu");
    await press("playground-code-menu-reset");
    expect(resetOutcome()).toStrictEqual(expected);
  });
});
