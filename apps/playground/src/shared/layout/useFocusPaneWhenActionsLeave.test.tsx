// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { KEY_BAR_TEST_ID } from "../key-bar/useKeyBarTarget";
import {
  type ActionsPlacementStore,
  useFocusPaneWhenActionsLeave,
} from "./useFocusPaneWhenActionsLeave";

afterEach(cleanup);

describe("useFocusPaneWhenActionsLeave", () => {
  it.each([
    ["帯のボタン", 1, "band"],
    ["キーの列のボタン", 0, KEY_BAR_TEST_ID],
  ])("%sにフォーカスがあるまま記事のバーへ移ると、ペインへ移すのは %i 回", (_, calls, testId) => {
    let actionsInBar = false;
    let notify = () => {};
    const store: ActionsPlacementStore = {
      subscribe: (onChange) => {
        notify = onChange;
        return () => {};
      },
      getSnapshot: () => ({ actionsInBar }),
    };
    const focusPane = vi.fn();
    function Layout() {
      useFocusPaneWhenActionsLeave(store, focusPane);
      return (
        <div data-testid={testId}>
          <button data-element="「実行」ボタン" type="button">
            実行
          </button>
        </div>
      );
    }
    render(<Layout />);
    screen.getByRole("button").focus();

    actionsInBar = true;
    notify();

    expect(focusPane).toHaveBeenCalledTimes(calls);
  });
});
