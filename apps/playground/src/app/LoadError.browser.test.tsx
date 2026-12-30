import "../playground.css";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";

import { CodeMain } from "./CodeMain";
import { LoadError } from "./LoadError";

afterEach(cleanup);

it.each([
  [390, 844, true, "0px"],
  [390, 844, false, "0px"],
  [844, 360, false, "0px"],
  [1280, 800, false, "6px"],
])("%d×%d（埋め込み %s）の読み込みの失敗の下の余白は %s", async (w, h, embedded, expected) => {
  await page.viewport(w, h);
  render(
    <CodeMain column embedded={embedded}>
      <LoadError embedded={embedded} reason="unavailable" />
    </CodeMain>,
  );
  const root = screen.getByTestId("playground-code-load-failed").parentElement;
  expect(root && getComputedStyle(root).marginBlockEnd).toBe(expected);
});
