import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { ThemeMenu } from "./ThemeMenu";

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset["themeSetting"];
  delete document.documentElement.dataset["theme"];
});

describe("ThemeMenu", () => {
  it("選んでいないときは「自動」に印が付き、開くボタンの名前が「明るさ: 自動」になる", () => {
    render(<ThemeMenu testId="theme" />);
    const button = screen.getByRole("button", { name: "明るさ: 自動" });

    fireEvent.click(button);

    expect(screen.getByTestId("theme-auto").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("theme-light").getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("theme-dark").getAttribute("aria-checked")).toBe("false");
  });

  it("項目を選ぶと、明るさと名前が替わり、フォーカスが開くボタンに戻る", () => {
    render(<ThemeMenu testId="theme" />);
    const button = screen.getByTestId("theme");
    fireEvent.click(button);

    fireEvent.click(screen.getByTestId("theme-dark"));

    expect(document.documentElement.dataset["theme"]).toBe("dark");
    expect(localStorage.getItem("fd-theme")).toBe("dark");
    expect(button.getAttribute("aria-label")).toBe("明るさ: ダーク");
    expect(document.activeElement).toBe(button);
  });
});
