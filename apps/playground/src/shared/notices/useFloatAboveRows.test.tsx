// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFloatAboveRows } from "./useFloatAboveRows";

const observed = new Set<Element>();

function Harness({ count }: { count: number }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  useFloatAboveRows(anchorRef, floatRef);
  return (
    <div data-testid="anchor" ref={anchorRef}>
      <div data-testid="float" data-toast-avoid="bottom" ref={floatRef}>
        {count > 0 && <button type="button">通知</button>}
      </div>
    </div>
  );
}

/** 予約した測り直しが済むまで待つ。 */
const settle = () =>
  act(async () => {
    for (let frame = 0; frame < 2; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });

const appendRow = () => {
  const row = document.createElement("div");
  row.dataset["toastAvoid"] = "bottom";
  document.body.append(row);
  return row;
};

const appendInset = () => {
  const inset = document.createElement("div");
  inset.dataset["floatInset"] = "";
  document.body.append(inset);
  return inset;
};

beforeEach(() => {
  observed.clear();
  vi.stubGlobal("ResizeObserver", function () {
    return {
      observe: (element: Element) => observed.add(element),
      unobserve: (element: Element) => observed.delete(element),
      disconnect: () => observed.clear(),
    };
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 60, 24));
  vi.spyOn(window, "getComputedStyle").mockReturnValue(
    Object.assign(document.createElement("div").style, { insetInlineEnd: "12.5px" }),
  );
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useFloatAboveRows", () => {
  it("行の作り直しを繰り返しても、大きさを監視する対象は増えない", async () => {
    const view = render(<Harness count={1} />);
    for (let round = 0; round < 3; round += 1) {
      const row = appendRow();
      await settle();
      row.remove();
      await settle();
    }
    const row = appendRow();
    await settle();

    expect([...observed]).toStrictEqual([
      view.getByTestId("anchor"),
      view.getByTestId("float"),
      row,
    ]);
  });

  it("通知が 0 件の間は、行の出入りがあっても測らない", async () => {
    render(<Harness count={0} />);
    const measure = vi.mocked(Element.prototype.getBoundingClientRect);

    appendRow();
    appendInset();
    document.body.className = "changed";
    window.dispatchEvent(new Event("resize"));
    await settle();

    expect({ measured: measure.mock.calls.length, observed: observed.size }).toStrictEqual({
      measured: 0,
      observed: 0,
    });
  });

  it("ボタンが消えると余白を 1 回だけ戻し、その後は測らない", async () => {
    const view = render(<Harness count={1} />);
    const inset = appendInset();
    await settle();
    const write = vi.spyOn(inset.style, "setProperty");

    view.rerender(<Harness count={0} />);
    await settle();
    const measured = vi.mocked(Element.prototype.getBoundingClientRect).mock.calls.length;
    document.body.className = "changed";
    await settle();

    expect({
      writes: write.mock.calls,
      measuredAfter:
        vi.mocked(Element.prototype.getBoundingClientRect).mock.calls.length - measured,
      observed: observed.size,
    }).toStrictEqual({ writes: [["--float-inset", ""]], measuredAfter: 0, observed: 0 });
  });

  it("ブラウザが値を丸めて返しても、同じ値は書き直さない", async () => {
    const view = render(<Harness count={0} />);
    const float = view.getByTestId("float");
    const inset = appendInset();
    const offset = vi.fn();
    Object.defineProperty(float.style, "insetBlockEnd", { get: () => "0px", set: offset });
    vi.spyOn(inset.style, "getPropertyValue").mockReturnValue("0px");
    const write = vi.spyOn(inset.style, "setProperty");

    view.rerender(<Harness count={1} />);
    await settle();
    window.dispatchEvent(new Event("resize"));
    await settle();

    expect({ offset: offset.mock.calls.length, inset: write.mock.calls.length }).toStrictEqual({
      offset: 1,
      inset: 1,
    });
  });
});
