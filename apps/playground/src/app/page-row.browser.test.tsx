import "../playground.css";

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { nodeHttpSample } from "../domain/samples/samples";
import { PageHeader } from "../shared/page-header/PageHeader";
import { fakeSqlSession } from "../features/sql-client/fake-session.adapter";
import { articleLink } from "../infrastructure/article-link/article-connection";
import { createStore } from "../shared/store/store";
import { CodeMain } from "./CodeMain";
import { nodeSession, renderNode, renderSql } from "./notices-harness";

afterEach(cleanup);

const view = (embedded: boolean, onMount: () => void, siteHeader = false) => {
  const Pane = () => {
    useEffect(onMount, []);
    return <p>ペイン</p>;
  };
  return (
    <CodeMain column={siteHeader} embedded={embedded} siteHeader={siteHeader}>
      <PageHeader data-testid="row">帯</PageHeader>
      <Pane />
    </CodeMain>
  );
};

const inMain = () => within(screen.getByRole("main")).queryByTestId("row") !== null;
const banners = () => page.getByRole("banner").elements().length;

it.each([
  ["PC の単独の画面", 1280, 800, false, false],
  ["高さ 500px の単独の画面", 1280, 500, false, false],
  ["幅 48rem 未満の単独の画面", 390, 844, false, true],
  ["高さ 500px 未満の単独の画面", 844, 390, false, true],
  ["埋め込み", 1280, 800, true, true],
] as const)("%sの帯が main の中にあるか", async (_, width, height, embedded, expected) => {
  await page.viewport(width, height);
  render(view(embedded, () => undefined));

  expect(inMain()).toBe(expected);
  expect(screen.getByTestId("row").getAttribute("role")).toBe(expected ? "none" : null);
  expect(banners()).toBe(expected ? 0 : 1);
  expect(screen.queryByTestId("playground-header")).toBeNull();
});

it("帯を持たない画面は、PC でサイトのヘッダーを上に置く", async () => {
  await page.viewport(1280, 800);
  render(view(false, () => undefined, true));

  expect(screen.queryByTestId("playground-header")).not.toBeNull();
});

it("PC の単独の画面の枠は、サイトのヘッダーの分を引かず、ページを送れるようにしない", async () => {
  await page.viewport(1280, 800);
  render(view(false, () => undefined));
  const main = screen.getByRole("main");

  expect(Math.round(main.getBoundingClientRect().bottom)).toBe(788);
  expect(document.documentElement.scrollHeight).toBe(800);
});

it("画面の大きさが境目をまたいでも、ペインを作り直さない", async () => {
  await page.viewport(1280, 800);
  const onMount = vi.fn();
  render(view(false, onMount));

  await page.viewport(390, 844);
  await expect.poll(inMain).toBe(true);
  await page.viewport(1280, 800);
  await expect.poll(inMain).toBe(false);

  expect(onMount).toHaveBeenCalledTimes(1);
});

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const renderPc = async (overrides: Parameters<typeof nodeSession>[0] = {}) => {
  await page.viewport(1280, 800);
  await renderNode({ session: nodeSession(overrides) });
  await screen.findByTestId("playground-code-menu");
};

const renderSavedSql = async () => {
  await page.viewport(1280, 800);
  await renderSql({
    session: fakeSqlSession({ hasSaved: createStore(true) }),
    embedded: false,
  });
  await screen.findByTestId("playground-code-menu");
};

/** 「…」を開き、End キーで最後の「初期の状態に戻す」へ移る。 */
const focusReset = async () => {
  fireEvent.click(byId("menu"));
  await userEvent.keyboard("{End}");
  expect(document.activeElement).toBe(byId("menu-reset"));
};

/** 開いた面や帯の要素を用意して、境目をまたいでも残ることを調べる要素を返す。 */
const KEPT: [string, () => Promise<Element[]>][] = [
  [
    "一覧へ戻る矢印のフォーカス",
    async () => {
      await renderPc();
      act(() => byId("header-list").focus());
      return [byId("header-list")];
    },
  ],
  [
    "「実行」のフォーカス",
    async () => {
      await renderPc();
      act(() => byId("run").focus());
      return [byId("run")];
    },
  ],
  [
    "開いた「…」",
    async () => {
      await renderPc();
      fireEvent.click(byId("menu"));
      return [byId("menu-save"), screen.getByRole("menu")];
    },
  ],
  [
    "Node の教材の「初期の状態に戻す」のフォーカス",
    async () => {
      await renderPc({ hasSaved: createStore(true) });
      await focusReset();
      return [byId("menu-reset"), screen.getByRole("menu")];
    },
  ],
  [
    "SQL だけの教材の「初期の状態に戻す」のフォーカス",
    async () => {
      await renderSavedSql();
      await focusReset();
      return [byId("menu-reset"), screen.getByRole("menu")];
    },
  ],
  [
    "保存の状態の説明",
    async () => {
      await renderPc();
      fireEvent.click(byId("menu"));
      fireEvent.click(byId("menu-help"));
      return [byId("menu"), byId("help-text")];
    },
  ],
  [
    "教材の名前の全文",
    async () => {
      await renderPc();
      fireEvent.click(byId("project-name"));
      return [byId("project-name"), byId("project-name-full")];
    },
  ],
  [
    "サンプルの切り替えの確認",
    async () => {
      await renderPc({ sample: nodeHttpSample, saveFailed: createStore(true) });
      fireEvent.click(byId("sample-menu"));
      fireEvent.click(byId("sample-item-hono"));
      return [byId("sample-switch-dialog-cancel")];
    },
  ],
];

describe.each([
  ["幅 48rem", 390, 844],
  ["高さ 500px", 1280, 499],
])("%sの境目をまたぐ", (_, width, height) => {
  it.each(KEPT)("%sは残る", async (_name, open) => {
    const kept = await open();
    const focused = document.activeElement;
    expect(focused).not.toBe(document.body);

    await act(() => page.viewport(width, height));
    await expect.poll(banners).toBe(0);
    expect(kept.map((element) => element.isConnected)).not.toContain(false);
    expect(document.activeElement).toBe(focused);

    await act(() => page.viewport(1280, 800));
    await expect.poll(banners).toBe(1);
    expect(kept.map((element) => element.isConnected)).not.toContain(false);
    expect(document.activeElement).toBe(focused);
  });
});

describe.each([
  ["幅 48rem", 390, 844],
  ["高さ 500px", 1280, 499],
])("%sの境目をまたいだ後の「…」のキーの操作", (_, width, height) => {
  const resize = (isPc: boolean) =>
    act(() => page.viewport(isPc ? 1280 : width, isPc ? 800 : height));

  it.each([
    [
      "Node の教材で PC から狭い配置",
      () => renderPc({ hasSaved: createStore(true) }),
      true,
      "menu-licenses",
    ],
    [
      "Node の教材で狭い配置から PC ",
      () => renderPc({ hasSaved: createStore(true) }),
      false,
      "theme-dark",
    ],
    ["SQL だけの教材で PC から狭い配置", renderSavedSql, true, "menu-help"],
    ["SQL だけの教材で狭い配置から PC ", renderSavedSql, false, "theme-dark"],
  ] as const)("%sへ移っても、上矢印と Escape が使える", async (_name, open, fromPc, previous) => {
    await open();
    await resize(fromPc);
    await expect.poll(banners).toBe(fromPc ? 1 : 0);
    await focusReset();

    await resize(!fromPc);
    await expect.poll(banners).toBe(fromPc ? 0 : 1);
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(byId(previous));

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(byId("menu"));
  });
});

it("SQL だけの教材の「…」は、「記事」、明るさの 3 つ、「初期の状態に戻す」の順に並べる", async () => {
  await page.viewport(1280, 800);
  await renderSql({
    session: fakeSqlSession({ hasSaved: createStore(true) }),
    embedded: false,
  });
  fireEvent.click(await screen.findByTestId("playground-code-menu"));
  const items = [...screen.getByRole("menu").querySelectorAll("[role^=menuitem]")];

  expect(items.map((item) => item.textContent).slice(-5)).toStrictEqual([
    "記事",
    "自動",
    "ライト",
    "ダーク",
    "初期の状態に戻す",
  ]);
});

// constraint: articleLink の接続はファイルの中で残るので、接続するテストを最後に置く
it("記事とつながった SQL だけの枠の帯は、banner の役割を持たない", async () => {
  await page.viewport(1280, 800);
  await renderSql({ session: fakeSqlSession(), embedded: true, projectId: "intro/sql" });
  await act(async () => articleLink.receive({ type: "connect", version: 1, controlsPanes: true }));

  expect(byId("toolbar").getAttribute("role")).toBe("none");
});
