import "../../../playground.css";

import type { SqlResponse } from "@fukuemon/sql-runtime";
import type { LoadPhase } from "@fukuemon/sql-runtime/worker";
import { ToastProvider } from "@fukuemon/ui";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { createStore } from "../../../shared/store/store";
import { NodeLayout } from "./NodeLayout.container";
import {
  fakeNodeSession,
  fakeRuntime,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../session/fake-session.adapter";

afterEach(cleanup);

const response: SqlResponse = {
  results: [
    {
      fields: ["answer"],
      fieldTypes: [23],
      rows: [[1]],
      affectedRows: 0,
      totalRows: 1,
      truncated: false,
    },
  ],
  ms: 1,
};

/** 実際の Worker と同じく、初めの run で読み込みを始め、応答はテストが返すまで保留する DB。 */
const heldDatabase = () => {
  const phase = createStore<LoadPhase>({ kind: "idle" });
  const answers: ((response: SqlResponse) => void)[] = [];
  const database = fakeWorkerSqlDatabase({
    phase,
    run: () => {
      if (phase.getSnapshot().kind === "idle") phase.set({ kind: "loading" });
      return new Promise<SqlResponse>((resolve) => answers.push(resolve));
    },
  });
  const answer = () =>
    act(async () => {
      phase.set({ kind: "ready" });
      answers.shift()?.(response);
    });
  return { database, phase, answer };
};

const open = async (width: number, database: ReturnType<typeof heldDatabase>["database"]) => {
  await page.viewport(width, 800);
  const running = {
    runtime: fakeRuntime(),
    log: createStore([]),
    terminal: fakeShellTerminal(),
  };
  const session = fakeNodeSession({
    project: { ...nodeDefaultProject, database: true },
    database,
    runtime: createStore(Promise.resolve({ kind: "running" as const, ...running })),
    workspace: createStore(running),
  });
  // constraint: ペインは実行環境の Promise を待って中断するので、await しない act では passive effect が流れない
  await act(async () =>
    render(
      <ToastProvider>
        <main style={{ display: "flex", flexDirection: "column", blockSize: "100dvh" }}>
          <NodeLayout
            embedded={false}
            panes={{ node: true, sql: true }}
            selection={parseRuntimes("?runtimes=node,sql")}
            session={session}
          />
        </main>
      </ToastProvider>,
    ),
  );
  const [tab] = await screen.findAllByRole("tab", { name: "SQL" });
  if (!tab) throw new Error("SQL のタブが無い");
  await act(async () => userEvent.click(tab));
  return screen.findByTestId("playground-code-sql-result");
};

/** 結果の欄に出た待ちの文を、途中で替わったものも含めて記録する。 */
const recordWaits = (result: HTMLElement) => {
  const seen: string[] = [];
  const read = () => {
    const text = within(result).queryByRole("status")?.textContent;
    if (text && seen.at(-1) !== text) seen.push(text);
  };
  new MutationObserver(read).observe(result, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  return seen;
};

// constraint: act でまとめると途中の描画が画面に出ないので、押すのは act の外で行う
const press = () => userEvent.click(screen.getByTestId("playground-code-sql-run"));

describe("Node と一緒に使う SQL のペインの待ちの文", () => {
  it("初めての実行の間は、案内を消して読み込みの文だけを出し、応答の後に結果を出す", async () => {
    const { database, phase, answer } = heldDatabase();
    const result = await open(1280, database);
    expect(result.textContent).toContain("まだ実行していません");
    const seen = recordWaits(result);

    await press();

    await waitFor(() => expect(result.textContent).toContain("DB を読み込んでいます"));
    expect(result.textContent).not.toContain("まだ実行していません");
    expect(seen).toStrictEqual(["DB を読み込んでいます"]);
    await act(async () => phase.set({ kind: "ready" }));
    expect(within(result).getByRole("status").textContent).toBe("SQL を実行しています");
    await answer();
    await waitFor(() => expect(result.textContent).toContain("実行しました"));
    expect(within(result).queryByRole("status")).toBeNull();
  });

  it("実行していなくても、DB を読み込んでいる間は読み込みの文を出し、終わると案内に戻る", async () => {
    const { database, phase } = heldDatabase();
    const result = await open(1280, database);

    for (const kind of ["loading", "seeding"] as const) {
      await act(async () => phase.set({ kind }));

      expect(within(result).getByRole("status").textContent).toBe("DB を読み込んでいます");
      expect(result.textContent).not.toContain("まだ実行していません");
    }
    await act(async () => phase.set({ kind: "ready" }));
    expect(within(result).queryByRole("status")).toBeNull();
    expect(result.textContent).toContain("まだ実行していません");
  });

  it("DB の読み込みに失敗した後の再実行では、読み込みの文だけを出す", async () => {
    const { database, phase, answer } = heldDatabase();
    const result = await open(1280, database);
    await act(async () =>
      phase.set({ kind: "failed", error: { message: "PGlite を読み込めませんでした" } }),
    );
    const seen = recordWaits(result);

    // constraint: 実際の DB は Worker を作り直すまで failed のままなので、応答を保留した直後は failed で実行中になる
    await press();

    await within(result).findByRole("status");
    await act(async () => phase.set({ kind: "loading" }));
    expect(seen).toStrictEqual(["DB を読み込んでいます"]);
    await answer();
  });

  it.each([1280, 390])(
    "幅 %d で、前の結果があるときの実行中の文は、結果の見出しに重ならずに上に出る",
    async (width) => {
      const { database, answer } = heldDatabase();
      const result = await open(width, database);
      await press();
      await answer();
      await waitFor(() => expect(result.textContent).toContain("実行しました"));

      await press();

      const wait = await within(result).findByRole("status");
      expect(wait.textContent).toBe("SQL を実行しています");
      const heading = within(result).getByText(/実行しました/);
      expect(wait.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        heading.getBoundingClientRect().top,
      );
      await answer();
    },
  );
});
