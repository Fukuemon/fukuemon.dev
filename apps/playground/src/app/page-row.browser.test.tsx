import "../playground.css";

import { cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { PageHeader } from "../shared/page-header/PageHeader";
import { CodeMain } from "./CodeMain";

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

const inMain = () => screen.getByTestId("row").closest("main") !== null;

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
