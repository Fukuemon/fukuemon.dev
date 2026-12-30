import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { htmlElement, present } from "../../test/present";
import { Tabs } from "./Tabs";

const NAMES = ["index.js", "server.js", "package.json", "README.md", "schema.sql"];
const LAST = "schema.sql";
const WIDE = 900;
const NARROW = 240;

const onSelect = vi.fn<(id: string) => void>();
const onClose = vi.fn<(id: string) => void>();

/** `shrinkOnMouseDown` は、押したときにエディタのフォーカスが外れ、右に「保存」が出て並びが狭くなる画面の代わりである。 */
function Files({ shrinkOnMouseDown = false, hideBar = false }) {
  const [selected, setSelected] = useState(LAST);
  const [width, setWidth] = useState(WIDE);
  return (
    <div
      data-testid="box"
      onMouseDown={() => {
        if (shrinkOnMouseDown) setWidth(NARROW);
      }}
      role="presentation"
      style={{ width }}
    >
      <Tabs
        hideBar={hideBar}
        items={NAMES.map((id) => ({ id, label: id, content: null, closable: true }))}
        label="開いたファイル"
        onClose={onClose}
        onSelect={(id) => {
          onSelect(id);
          setSelected(id);
        }}
        selectedId={selected}
      />
    </div>
  );
}

const list = () => screen.getByRole("tablist");
const tab = (name: string) => screen.getByRole("tab", { name });
const visible = (name: string) => {
  const outer = list().getBoundingClientRect();
  const box = tab(name).getBoundingClientRect();
  return box.left >= outer.left - 0.5 && box.right <= outer.right + 0.5;
};
const frames = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const resize = async (width: number) => {
  screen.getByTestId("box").style.width = `${width}px`;
  await frames();
};

const fire = (target: Element, type: string, pointerType: "mouse" | "touch" = "touch") => {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerType }),
    );
  });
};
const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  onSelect.mockClear();
  onClose.mockClear();
});

describe("Tabs を押している間に並びの幅が縮むとき", () => {
  it("押したタブの onSelect を呼び、押し終わった後に、選んだタブを見せる", async () => {
    render(<Files shrinkOnMouseDown />);
    await userEvent.click(tab("server.js"), { delay: 100 });
    expect(onSelect.mock.calls).toStrictEqual([["server.js"]]);
    await expect.poll(() => visible("server.js")).toBe(true);
  });

  it("閉じるボタンを押すと onClose を呼び、押し終わった後に、選んだままのタブを見せる", async () => {
    render(<Files shrinkOnMouseDown />);
    const close = present(htmlElement(tab("index.js").parentElement).querySelector("[aria-label]"));
    await userEvent.click(close, { delay: 100 });
    expect(onClose.mock.calls).toStrictEqual([["index.js"]]);
    expect(onSelect).not.toHaveBeenCalled();
    await expect.poll(() => visible(LAST)).toBe(true);
  });

  it("中ボタンで押すと onClose を呼び、押し終わった後に、選んだままのタブを見せる", async () => {
    render(<Files shrinkOnMouseDown />);
    await userEvent.click(tab("index.js"), { button: "middle", delay: 100 });
    expect(onClose.mock.calls).toStrictEqual([["index.js"]]);
    await expect.poll(() => visible(LAST)).toBe(true);
  });
});

describe("Tabs を押した後に click が来ないとき", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** 並びを押したまま幅を縮め、並びが動いていないことを確かめる。 */
  const pressAndShrink = async (pointerType: "mouse" | "touch" = "touch") => {
    fire(tab("index.js"), "pointerdown", pointerType);
    await resize(NARROW);
    expect({ left: list().scrollLeft, visible: visible(LAST) }).toStrictEqual({
      left: 0,
      visible: false,
    });
  };
  /** 選んだタブを見せ、その後の幅の変化でも合わせ直すことを確かめる。 */
  const expectFollowing = async () => {
    expect(visible(LAST)).toBe(true);
    await resize(WIDE);
    await resize(NARROW);
    expect(visible(LAST)).toBe(true);
  };

  it("マウスを並びの外で離すと、合わせ直す", async () => {
    render(<Files />);
    await pressAndShrink("mouse");
    fire(document.body, "pointerup", "mouse");
    fire(document.body, "mouseup", "mouse");
    pass(0);
    await expectFollowing();
  });

  it.each(["pointercancel", "contextmenu"])("%s が来ると、すぐに合わせ直す", async (type) => {
    render(<Files />);
    await pressAndShrink();
    fire(tab("index.js"), type);
    await expectFollowing();
  });

  it("離したことが届かなくても、別の場所を次に押すと合わせ直す", async () => {
    render(<Files />);
    await pressAndShrink("mouse");
    fire(document.body, "pointerdown", "mouse");
    await expectFollowing();
  });

  it("指を離した後は 500ms まで click を待ち、来なければ合わせ直す", async () => {
    render(<Files />);
    await pressAndShrink();
    fire(tab("index.js"), "pointerup");
    pass(499);
    expect(visible(LAST)).toBe(false);
    pass(1);
    await expectFollowing();
  });

  it("前に指を離したときの待ち時間は、次に押している間の保留を終わらせない", async () => {
    render(<Files />);
    await pressAndShrink();
    fire(tab("index.js"), "pointerup");
    pass(400);
    fire(tab("index.js"), "pointerdown");
    pass(5000);
    expect(visible(LAST)).toBe(false);
    fire(tab("index.js"), "pointerup");
    pass(499);
    expect(visible(LAST)).toBe(false);
    pass(1);
    await expectFollowing();
  });

  it("指を離した後に遅れて click が来るときは、押したタブを選んでから合わせる", async () => {
    render(<Files />);
    await pressAndShrink();
    fire(tab("index.js"), "pointerup");
    pass(350);
    for (const type of ["mousedown", "mouseup", "click"]) fire(tab("index.js"), type);
    pass(0);
    expect(onSelect.mock.calls).toStrictEqual([["index.js"]]);
    expect({ left: list().scrollLeft, visible: visible("index.js") }).toStrictEqual({
      left: 0,
      visible: true,
    });
  });

  it("待っている間に部品が消えると、待ち時間を消す", async () => {
    const { unmount } = render(<Files />);
    await pressAndShrink();
    const before = vi.getTimerCount();
    fire(tab("index.js"), "pointerup");
    expect(vi.getTimerCount()).toBe(before + 1);
    unmount();
    expect(vi.getTimerCount()).toBe(before);
  });

  it("押している間に部品が消えると、離しても待ち時間を始めない", async () => {
    const { unmount } = render(<Files />);
    await pressAndShrink();
    unmount();
    const before = vi.getTimerCount();
    fire(document.body, "pointerup");
    expect(vi.getTimerCount()).toBe(before);
  });

  it("押している間に並びが隠れても、離した後に見せ直すと合わせる", async () => {
    const { rerender } = render(<Files />);
    await pressAndShrink();
    rerender(<Files hideBar />);
    fire(document.body, "pointerup");
    pass(500);
    rerender(<Files />);
    await frames();
    await expectFollowing();
  });

  it("pointerdown の無い click の後は、幅の変化にすぐ合わせる", async () => {
    render(<Files />);
    act(() => tab("package.json").click());
    await resize(NARROW);
    expect(visible("package.json")).toBe(true);
  });

  it("押してから手で送ったときは、押し終わっても送り直さない", async () => {
    render(<Files />);
    await resize(NARROW);
    fire(tab("index.js"), "pointerdown");
    list().scrollLeft = 0;
    fire(tab("index.js"), "pointercancel");
    await frames();
    expect(list().scrollLeft).toBe(0);
  });

  it("押している間に幅が広がってから縮んでも、手で送ったと扱わず、押し終わると合わせ直す", async () => {
    render(<Files />);
    await resize(NARROW);
    fire(tab("index.js"), "pointerdown");
    await resize(NARROW + 100);
    await resize(NARROW);
    expect(visible(LAST)).toBe(false);
    fire(tab("index.js"), "pointercancel");
    await expectFollowing();
  });
});
