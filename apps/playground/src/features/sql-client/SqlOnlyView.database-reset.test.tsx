// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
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
} from "../../infrastructure/database/fake-reset-scenarios.adapter";
import { createDatabaseWrittenMark } from "../../infrastructure/persistence/database-written-mark";
import { createSqlSession } from "./session.adapter";
import { SqlOnlyView } from "./SqlOnlyView.container";

const DB_BOOT_TIMEOUT_MS = 20_000;

const project = {
  tool: "sql",
  version: "v1",
  files: { "query.sql": "select 1;" },
  open: "query.sql",
  initialSql: "create table t (id int)",
} as const;

beforeEach(stubResetScreen);

afterEach(() => {
  cleanup();
  unstubResetScreen();
});

const open = async (saved: boolean) => {
  const storageName = saved ? "node/test" : undefined;
  const fake = createInProcessDatabase({
    initialSql: project.initialSql,
    ...(storageName !== undefined && { storageName }),
  });
  const session = createSqlSession(project, () => failingClear(fake), {
    saved: { kind: "empty" },
    storage: {
      load: async () => ({ kind: "empty" }),
      save: async () => undefined,
      clear: async () => undefined,
    },
    ...(storageName !== undefined && { writtenMark: createDatabaseWrittenMark(storageName) }),
  });
  await session.load();
  await settle();
  return { session, events: databaseEvents(fake, session.execute, session.reset) };
};

describe("SQL だけの画面の「初期の状態に戻す」", { timeout: DB_BOOT_TIMEOUT_MS }, () => {
  it.each(RESET_SCENARIOS)("%s後", async (_, saved, operate, expected) => {
    const { session, events } = await open(saved);
    await operate(events);
    await act(async () => {
      render(
        <ToastProvider>
          <SqlOnlyView embedded nodeDatabase={false} projectName="SQL" session={session} />
          <ToastViewport testIds={{ toast: "toast", undo: "undo" }} />
        </ToastProvider>,
      );
    });
    await act(async () => fireEvent.click(screen.getByTestId("playground-code-reset")));
    expect(resetOutcome()).toStrictEqual(expected);
  });
});
