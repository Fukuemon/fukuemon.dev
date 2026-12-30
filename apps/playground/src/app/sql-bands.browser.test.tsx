import "../playground.css";

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { CodePage } from "./CodePage";

vi.mock("./open", async () => {
  const { fakeSqlSession: session } = await import("../features/sql-client/fake-session.adapter");
  const opened = Promise.resolve({ kind: "sql", session: session(), projectName: "PostgreSQL" });
  return { createScreenOpener: () => () => opened };
});

afterEach(cleanup);

const rect = (element: Element) => element.getBoundingClientRect();

const found = (element: Element | null | undefined) => {
  if (!element) throw new Error("要素が無い");
  return element;
};

const open = async (width: number, height: number) => {
  await page.viewport(width, height);
  await act(async () => {
    render(<CodePage embedded={false} search="?runtimes=sql" />);
  });
  await screen.findByTestId("playground-code-sql-query");
  return found(screen.getByRole("main").querySelector("header"));
};

describe("SQL だけの単独の画面", () => {
  it("幅 48rem 未満では、帯の周りと、教材名の帯とファイルのタブの帯の間に余白が無い", async () => {
    const band = await open(390, 844);
    const files = found(screen.getByRole("tablist", { name: "開いたファイル" }).parentElement);

    expect({
      left: rect(band).left,
      top: rect(band).top,
      gap: rect(files).top - rect(band).bottom,
    }).toStrictEqual({ left: 0, top: 0, gap: 0 });
  });

  it("同じ画面の幅を変えると、余白が追従する", async () => {
    const band = await open(390, 844);
    const files = () =>
      found(screen.getByRole("tablist", { name: "開いたファイル" }).parentElement);
    const position = () => ({ left: rect(band).left, top: rect(band).top });

    await act(() => page.viewport(844, 390));
    await expect.poll(position).toStrictEqual({ left: 6, top: 6 });

    await act(() => page.viewport(390, 844));
    await expect
      .poll(() => ({ ...position(), gap: rect(files()).top - rect(band).bottom }))
      .toStrictEqual({ left: 0, top: 0, gap: 0 });
  });

  it("低い画面のまま幅を変えても、余白が追従する", async () => {
    const band = await open(844, 390);
    const position = () => ({ left: rect(band).left, top: rect(band).top });

    await act(() => page.viewport(390, 390));
    await expect.poll(position).toStrictEqual({ left: 0, top: 0 });

    await act(() => page.viewport(844, 390));
    await expect.poll(position).toStrictEqual({ left: 6, top: 6 });
  });

  it("幅 48rem 以上の低い画面では、帯の周りの 6px の余白を変えない", async () => {
    const band = await open(844, 390);

    expect({ left: rect(band).left, top: rect(band).top }).toStrictEqual({ left: 6, top: 6 });
  });
});
