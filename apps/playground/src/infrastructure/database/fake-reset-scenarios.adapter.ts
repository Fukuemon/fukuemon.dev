/** 「初期の状態に戻す」の確認を、2 つの画面のテストで同じ場面から確かめるための偽物。 */
import type { InProcessDatabase } from "@fukuemon/sql-runtime/testing";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { act, screen } from "@testing-library/react";
import { expect, vi } from "vitest";

const INSERT = "insert into t values (1)";

const SETTLE_MS = 100;

/** DB のメッセージが届き、書き換えの判定が終わるまで待つ。 */
export const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

/** 画面の描画に要るブラウザの機能を足す。外すときは unstubResetScreen を呼ぶ。 */
export const stubResetScreen = () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal("indexedDB", { databases: async () => [] });
  // constraint: jsdom は <dialog> の showModal と close を持たないので、open の属性だけを替える
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
  localStorage.clear();
};

export const unstubResetScreen = () => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
};

/** clear が DB を消した後に失敗する DB。偽物は、保存しない DB の削除を失敗させられないためである。 */
export const failingClear = (fake: InProcessDatabase): WorkerSqlDatabase => ({
  ...fake.database,
  clear: async () => {
    await fake.database.clear();
    throw new Error("消せない");
  },
});

/**
 * 画面の場面を作る操作。
 *
 * @param fake - 停止と応答の保留を起こす DB
 * @param send - 画面が SQL を送る操作
 * @param clear - 画面が DB を消す操作
 */
export const databaseEvents = (
  fake: InProcessDatabase,
  send: (sql: string) => Promise<unknown>,
  clear: () => Promise<unknown>,
) => {
  /** 応答を止めたまま SQL を送り、DB に届いてから next を行う。 */
  const beforeResponse = async (sql: string, next: () => Promise<void>) => {
    const release = fake.hold();
    await act(async () => {
      void send(sql);
      await settle();
      await next();
      release();
      await settle();
    });
  };
  return {
    run: async (...statements: string[]) => {
      for (const sql of statements) {
        await act(async () => {
          await send(sql);
          await settle();
        });
      }
    },
    stop: () => act(async () => fake.stop()),
    stopBeforeResponse: (sql: string) => beforeResponse(sql, async () => fake.stop()),
    failClearBeforeResponse: (sql: string) =>
      beforeResponse(sql, () => expect(clear()).rejects.toThrow("消せない")),
  };
};

/** 押した後の画面が、確認のダイアログと「取り消す」のどちらを出しているか。 */
export const resetOutcome = () => ({
  confirms: screen.queryByTestId("playground-code-reset-dialog")?.hasAttribute("open") ?? false,
  undoable: screen.queryByTestId("undo") !== null,
});

const ASKS = { confirms: true, undoable: false };
const UNDOABLE = { confirms: false, undoable: true };

type Events = ReturnType<typeof databaseEvents>;

/**
 * 場面の名前、保存する DB かどうか、操作、期待する画面の表。
 */
export const RESET_SCENARIOS: [string, boolean, (events: Events) => Promise<void>, typeof ASKS][] =
  [
    [
      "保存しない DB がトランザクションの途中で停止した",
      false,
      async (events) => {
        await events.run("begin", INSERT);
        await events.stop();
      },
      UNDOABLE,
    ],
    [
      "保存しない DB が書き込みの応答の前に停止した",
      false,
      (events) => events.stopBeforeResponse(INSERT),
      UNDOABLE,
    ],
    [
      "保存する DB がトランザクションの途中で停止した",
      true,
      async (events) => {
        await events.run("begin", INSERT);
        await events.stop();
      },
      ASKS,
    ],
    [
      "保存する DB が書き込みの応答の前に停止した",
      true,
      (events) => events.stopBeforeResponse(INSERT),
      ASKS,
    ],
    [
      "保存しない DB の判定の前の削除が失敗した",
      false,
      (events) => events.failClearBeforeResponse(INSERT),
      UNDOABLE,
    ],
    [
      "保存する DB の判定の前の削除が失敗した",
      true,
      (events) => events.failClearBeforeResponse(INSERT),
      ASKS,
    ],
    [
      "保存しない DB が停止した後に行を足した",
      false,
      async (events) => {
        await events.stop();
        await events.run(INSERT);
      },
      ASKS,
    ],
    ["新しい DB で読むだけの SQL を実行した", false, (events) => events.run("select 1"), UNDOABLE],
    [
      "新しい DB で書き込みを ROLLBACK で取り消した",
      false,
      (events) => events.run("begin", INSERT, "rollback"),
      UNDOABLE,
    ],
  ];
