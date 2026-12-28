// @vitest-environment jsdom
import { changeTheme } from "@fukuemon/ui/color-theme";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { LoadError } from "./LoadError";

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset["themeSetting"];
  delete document.documentElement.dataset["theme"];
});

it.each(["unavailable", "not-found"] as const)(
  "%s の一覧へのリンクは、明るさを選んだ後だけ theme を付ける",
  (reason) => {
    render(<LoadError embedded={false} reason={reason} />);
    const link = screen.getByTestId("playground-code-error-list");
    expect(link.getAttribute("href")).toBe("https://fukuemon.dev/playground");

    act(() => changeTheme(document.documentElement, () => localStorage, "dark"));

    expect(link.getAttribute("href")).toBe("https://fukuemon.dev/playground?theme=dark");
  },
);
