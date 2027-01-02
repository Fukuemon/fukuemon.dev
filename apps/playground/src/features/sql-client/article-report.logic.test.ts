import { describe, expect, it } from "vitest";

import { SQL_ARTICLE_PANES, sqlArticleState } from "./article-report.logic";

describe("SQL だけの教材の知らせ", () => {
  it("結果の面を preview にし、ログとターミナルは理由を付けて使えないとする", () => {
    expect(SQL_ARTICLE_PANES).toStrictEqual([
      { id: "editor", available: true },
      { id: "preview", available: true },
      { id: "log", available: false, reason: "SQL の教材では、ログは使えません。" },
      { id: "terminal", available: false, reason: "SQL の教材では、ターミナルは使えません。" },
    ]);
  });

  it("実行中も「実行」は押せると知らせ、実行中であることを別に知らせる", () => {
    const value = sqlArticleState({
      pane: "input",
      ran: true,
      running: true,
      canSave: true,
      saveFailed: false,
      conflicted: false,
      queryUnsaved: false,
    });

    expect({ canRun: value.canRun, running: value.running }).toStrictEqual({
      canRun: true,
      running: true,
    });
  });

  it("実行するまで boot を idle にする", () => {
    const value = {
      pane: "input",
      running: false,
      canSave: true,
      saveFailed: false,
      conflicted: false,
      queryUnsaved: false,
    };

    expect([
      sqlArticleState({ ...value, ran: false }).boot,
      sqlArticleState({ ...value, ran: true }).boot,
    ]).toStrictEqual(["idle", "ready"]);
  });

  it.each([
    ["別のタブの保存で保存を止めた", { conflicted: true, queryUnsaved: true }, "over-limit"],
    ["別のタブの保存で止め、失敗もした", { conflicted: true, saveFailed: true }, "over-limit"],
    ["保存に失敗した", { saveFailed: true, queryUnsaved: true }, "failed"],
    ["保存できない", { canSave: false, conflicted: true }, "unavailable"],
  ])("%sときの save", (_, overrides, save) => {
    const value = {
      pane: "input",
      ran: true,
      running: false,
      canSave: true,
      saveFailed: false,
      conflicted: false,
      queryUnsaved: false,
      ...overrides,
    };

    expect(sqlArticleState(value).save).toBe(save);
  });
});
