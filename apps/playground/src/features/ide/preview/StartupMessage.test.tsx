// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StartupMessage } from "./StartupMessage.view";

afterEach(cleanup);

describe("StartupMessage の起動の失敗の読み上げ", () => {
  it.each([
    [false, 1],
    [true, 0],
  ])("Toast が読み終えたかが %s のとき、alert を %d 件にすること", (isBootFailureRead, count) => {
    render(
      <StartupMessage
        bootFailure="failed"
        isBootFailureRead={isBootFailureRead}
        startup={{ kind: "idle" }}
      />,
    );
    expect(screen.queryAllByRole("alert")).toHaveLength(count);
    expect(screen.getByText(/実行環境を起動できませんでした/)).toBeDefined();
  });
});
