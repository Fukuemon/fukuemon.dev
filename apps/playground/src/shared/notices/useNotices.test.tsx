// @vitest-environment jsdom
import { ToastProvider } from "@fukuemon/ui";
import { cleanup, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it } from "vitest";

import { useNoticeWhile } from "./useNotices";

afterEach(cleanup);

function Probe() {
  useNoticeWhile(
    "stopped",
    { kind: "danger", label: "停止", title: "DB が停止しました", message: "開き直します。" },
    { toast: true },
  );
  return null;
}

it("StrictMode でも、通知の読み上げは 1 回にする", () => {
  render(
    <StrictMode>
      <ToastProvider>
        <Probe />
      </ToastProvider>
    </StrictMode>,
  );
  expect(screen.getByRole("alert").children).toHaveLength(1);
  expect(screen.getByRole("alert").textContent).toContain("DB が停止しました");
});
