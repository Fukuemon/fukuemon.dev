import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { createStore } from "../store/store";
import { useStore } from "../store/useStore";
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

  it("子の部品が先に自分の描き直しで操作を外し、別の描き直しで配置が替わるときは、移す", async () => {
    const move = vi.fn();
    const shown = createStore(true);
    function Child() {
      return useStore(shown) ? <button type="button">操作</button> : null;
    }
    function Parent({ layout }: { layout: string }) {
      useKeepControlFocus(true, layout, move);
      return <Child />;
    }
    const view = render(<Parent layout="a" />);
    await nextFrame();
    act(() => screen.getByRole("button").focus());
    await act(async () => shown.set(false));

    view.rerender(<Parent layout="b" />);
    await nextFrame();
    await nextFrame();

    expect(move).toHaveBeenCalledTimes(1);
  });

  it("操作が自分の動作で外れた後に配置が替わっても、移さない", async () => {
    const move = vi.fn();
    function Tabs({ layout }: { layout: string }) {
      const [open, setOpen] = useState(true);
      useKeepControlFocus(true, layout, move);
      return open ? (
        <button onClick={() => setOpen(false)} type="button">
          ×
        </button>
      ) : null;
    }
    const view = render(<Tabs layout="a" />);
    await nextFrame();
    await act(async () => userEvent.click(screen.getByRole("button")));
    await nextFrame();
    expect(document.activeElement).toBe(document.body);

    view.rerender(<Tabs layout="b" />);
    await nextFrame();
    await nextFrame();

    expect(move).not.toHaveBeenCalled();
  });

  it("記事の側を操作している間に操作が消えたときは、枠へ戻った後に配置が替わっても移さない", async () => {
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const move = vi.fn();
    const view = render(<Frame hidden={false} layout="a" move={move} />);
    act(() => screen.getByRole("button").focus());
    hasFocus.mockReturnValue(false);
    view.rerender(<Frame hidden layout="b" move={move} />);
    await nextFrame();
    await nextFrame();

    hasFocus.mockReturnValue(true);
    act(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    view.rerender(<Frame hidden layout="c" move={move} />);
    await nextFrame();
    await nextFrame();

    expect(move).not.toHaveBeenCalled();
    hasFocus.mockRestore();
  });

  it("プレビューの中にフォーカスがあるまま配置が替わっても、移さない", async () => {
    const move = vi.fn();
    function Preview({ layout, shown }: { layout: string; shown: boolean }) {
      useKeepControlFocus(true, layout, move);
      return (
        <>
          {shown && (
            <>
              <button type="button">操作</button>
              <iframe srcDoc="<button>中</button>" title="プレビュー" />
            </>
          )}
        </>
      );
    }
    const view = render(<Preview layout="a" shown />);
    const frame = screen.getByTitle<HTMLIFrameElement>("プレビュー");
    await vi.waitFor(() =>
      expect(Boolean(frame.contentDocument?.querySelector("button"))).toBe(true),
    );
    act(() => screen.getByRole("button").focus());
    act(() => frame.contentDocument?.querySelector("button")?.focus());
    await nextFrame();
    expect(document.activeElement === frame).toBe(true);

    view.rerender(<Preview layout="b" shown={false} />);
    await nextFrame();
    await nextFrame();

    expect(move).not.toHaveBeenCalled();
  });
});
