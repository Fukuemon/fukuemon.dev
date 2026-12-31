// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { articleLink } from "./article-connection";
import { useArticleFrame } from "./useArticleFrame";

afterEach(() => {
  cleanup();
  articleLink.connection.set(undefined);
  vi.unstubAllGlobals();
});

/** 画面の大きさと記事との接続をそろえて、hook の返り値を読む。 */
const read = ({
  projectId = "p",
  connect = true,
  controlsPanes = false,
  actions = "unplaced",
  narrow = false,
  short = false,
}: {
  projectId?: string | null;
  connect?: boolean;
  controlsPanes?: boolean;
  actions?: "unplaced" | "frame" | "bar";
  narrow?: boolean;
  short?: boolean;
}) => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-height") ? short : narrow,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  if (connect) {
    articleLink.connection.set({
      controlsPanes,
      count: 1,
      actionsInFrame: actions === "frame",
      actionsInBar: actions === "bar",
      actionsRequest: 0,
      closeInFrame: false,
    });
  }
  return renderHook(() => useArticleFrame(projectId ?? undefined)).result.current;
};

describe("useArticleFrame", () => {
  it.each([
    ["教材の ID が無い", { projectId: null, controlsPanes: true, actions: "frame" as const }],
    ["記事と接続していない", { connect: false }],
  ])("%sと、接続の状態はすべて false になる", (_, input) => {
    expect(read(input)).toMatchObject({
      connected: false,
      controlled: false,
      actionsInFrame: false,
      stacked: false,
    });
  });

  it.each([
    ["高さが足りる", {}, { controlled: false, stacked: true }],
    ["高さが低い", { short: true }, { controlled: false, stacked: false }],
    ["記事がペインを切り替える", { controlsPanes: true }, { controlled: true, stacked: false }],
  ])("接続して%sときの配置を返す", (_, input, expected) => {
    expect(read(input)).toMatchObject({ connected: true, ...expected });
  });

  it.each([
    ["記事がペインを切り替え、置き場が枠", true, "frame" as const, true],
    ["記事がペインを切り替え、置き場がバー", true, "bar" as const, false],
    ["記事がペインを切り替えず、置き場が枠", false, "frame" as const, false],
  ])("%sのとき actionsInFrame を返す", (_, controlsPanes, actions, expected) => {
    expect(read({ controlsPanes, actions }).actionsInFrame).toBe(expected);
  });

  it.each([
    ["幅が広い", { connect: false }, true],
    ["幅が狭く、接続していない", { narrow: true, connect: false }, false],
    ["幅が狭く、置き場を受ける前", { narrow: true, controlsPanes: true }, true],
    [
      "幅が狭く、置き場が枠",
      { narrow: true, controlsPanes: true, actions: "frame" as const },
      false,
    ],
    [
      "幅が狭く、置き場がバー",
      { narrow: true, controlsPanes: true, actions: "bar" as const },
      false,
    ],
  ])("%sときに状態の行を出すかを返す", (_, input, statusRow) => {
    expect(read(input).statusRow).toBe(statusRow);
  });
});
