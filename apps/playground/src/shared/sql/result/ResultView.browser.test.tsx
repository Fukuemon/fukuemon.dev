import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ResultView } from "./ResultView";

afterEach(cleanup);

describe("ResultView のエラー", () => {
  it.each([
    ["SQL を実行できませんでした", { message: "division by zero", code: "22012" }],
    ["実行できませんでした", { message: "division by zero" }],
  ])("「%s」は、題を中央に、本文を左にそろえる", (title, error) => {
    render(<ResultView response={{ error, ms: 1 }} />);

    expect(getComputedStyle(screen.getByText(title)).textAlign).toBe("center");
    expect(getComputedStyle(screen.getByText("division by zero")).textAlign).toBe("left");
  });
});
