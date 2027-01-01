import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useKeepControlFocus } from "./useKeepControlFocus";

afterEach(cleanup);

const nextFrame = () => act(() => new Promise((resolve) => requestAnimationFrame(resolve)));

/** hidden の間も DOM に残る操作と、SQL の入力欄を持つ画面。 */
function Frame({ layout, hidden, move }: { layout: string; hidden: boolean; move: () => void }) {
  useKeepControlFocus(true, layout, move);
  return (
    <div hidden={hidden}>
      <button type="button">操作</button>
      <div data-testid="playground-code-sql-query">
        <textarea />
      </div>
    </div>
  );
}

describe("useKeepControlFocus", () => {
  it.each([
    { name: "隠れる操作にあったフォーカスは移す", role: "button", hidden: true, times: 1 },
    { name: "見えたままの操作のフォーカスは移さない", role: "button", hidden: false, times: 0 },
    { name: "隠れる入力欄にあったフォーカスは移さない", role: "textbox", hidden: true, times: 0 },
    {
      name: "訪問者が自分で外した操作は移さない",
      role: "button",
      hidden: true,
      times: 0,
      blurred: true,
    },
  ])("配置が替わるとき、$name", async ({ role, hidden, times, blurred }) => {
    const move = vi.fn();
    const view = render(<Frame hidden={false} layout="a" move={move} />);
    const control = screen.getByRole(role);
    act(() => control.focus());
    if (blurred) {
      act(() => control.blur());
      await nextFrame();
    }

    view.rerender(<Frame hidden={hidden} layout="b" move={move} />);
    await nextFrame();
    await nextFrame();

    expect(move).toHaveBeenCalledTimes(times);
  });
});
