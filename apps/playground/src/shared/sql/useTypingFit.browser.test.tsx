import { cleanup, render } from "@testing-library/react";
import { Activity, useMemo, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useTypingFit } from "./useTypingFit";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type FixtureProps = {
  height: number;
  active?: boolean;
  /** false にすると、実行の行を持たないペインにする。 */
  withRow?: boolean;
  /** false にすると、入力欄に CodeMirror の要素を持たないペインにする。 */
  withEditor?: boolean;
};

/** 入力欄 100px（上の余白 4px、行の高さ 20px）と実行の行 40px を持つペインと、その外のタブの帯 */
function Fixture({ height, active = true, withRow = true, withEditor = true }: FixtureProps) {
  const paneRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const [bandHidden, setBandHidden] = useState(false);
  const band = useMemo(() => ({ root: bandRef, onHidden: setBandHidden }), []);
  const rowHidden = useTypingFit(paneRef, active, band);
  return (
    <>
      <div ref={bandRef}>
        <div role="tablist" style={{ position: bandHidden ? "absolute" : "static" }}>
          <button role="tab" type="button">
            結果
          </button>
        </div>
      </div>
      <div ref={paneRef} style={{ blockSize: height, overflow: "hidden" }}>
        <div style={{ blockSize: 100, flexShrink: 0 }}>
          {withEditor && (
            <div className="cm-scroller">
              <div className="cm-content" style={{ paddingTop: 4 }}>
                <div className="cm-line" style={{ lineHeight: "20px" }}>
                  select 1;
                </div>
              </div>
            </div>
          )}
        </div>
        <div>
          {withRow && (
            <div style={{ blockSize: 40, visibility: rowHidden ? "hidden" : "visible" }}>行</div>
          )}
        </div>
      </div>
      <output>{`${rowHidden} ${bandHidden}`}</output>
    </>
  );
}

/** 帯 30px とペインを高さ 40px の縦の flex に並べ、帯を隠すとペインが 10px から 40px になる */
function Stacked({ onHidden }: { onHidden: (hidden: boolean) => void }) {
  const paneRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const [bandHidden, setBandHidden] = useState(false);
  const band = useMemo(
    () => ({
      root: bandRef,
      onHidden: (hidden: boolean) => {
        onHidden(hidden);
        setBandHidden(hidden);
      },
    }),
    [onHidden],
  );
  useTypingFit(paneRef, true, band);
  return (
    <div style={{ blockSize: 40, display: "flex", flexDirection: "column" }}>
      <div ref={bandRef}>
        <div role="tablist" style={{ position: bandHidden ? "absolute" : "static", blockSize: 30 }}>
          帯
        </div>
      </div>
      <div ref={paneRef} style={{ flex: 1, minBlockSize: 0, overflow: "hidden" }}>
        <div>
          <div className="cm-scroller">
            <div className="cm-content">
              <div className="cm-line" style={{ lineHeight: "20px" }}>
                select 1;
              </div>
            </div>
          </div>
        </div>
        <div>
          <div style={{ blockSize: 40 }}>行</div>
        </div>
      </div>
      <output>{String(bandHidden)}</output>
    </div>
  );
}

/** ResizeObserver の通知と描き直しが済むまで待つ */
const nextFrames = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });

const show = (props: FixtureProps) => {
  const view = render(<Fixture {...props} />);
  const state = () => view.container.querySelector("output")?.textContent;
  const tab = () => view.getByRole("tab", { hidden: true });
  return { ...view, state, tab };
};

describe("useTypingFit", () => {
  it.each([
    [200, "false false"],
    [120, "true false"],
    [10, "true true"],
    [0, "true true"],
  ])("高さ %ipx のペインでは、行と帯を隠すかが %s になる", async (height, expected) => {
    const { state } = show({ height });
    await expect.poll(state).toBe(expected);
  });

  it.each([
    [22, "true true"],
    [24, "true false"],
  ])("上の余白も数え、高さ %ipx のペインでは %s になる", async (height, expected) => {
    const { state } = show({ height });
    await expect.poll(state).toBe(expected);
  });

  it("帯にフォーカスがある間は帯を隠さず、外れると隠す", async () => {
    const view = show({ height: 120 });
    view.tab().focus();
    view.rerender(<Fixture height={10} />);
    await expect.poll(view.state).toBe("true false");
    view.tab().blur();
    await expect.poll(view.state).toBe("true true");
  });

  it("display: none にすると、直前の値を保つ", async () => {
    const view = show({ height: 10 });
    await expect.poll(view.state).toBe("true true");
    view.container.style.display = "none";
    await nextFrames();
    expect(view.state()).toBe("true true");
  });

  it("Activity で隠して戻すと、行の値を保ち、帯を測り直す", async () => {
    const tree = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <Fixture height={10} />
      </Activity>
    );
    const view = render(tree("visible"));
    const state = () => view.container.querySelector("output")?.textContent;
    await expect.poll(state).toBe("true true");
    view.rerender(tree("hidden"));
    await expect.poll(state).toBe("true false");
    view.rerender(tree("visible"));
    await expect.poll(state).toBe("true true");
  });

  it("ウィンドウが非アクティブになる focusout では、隠さない", async () => {
    const view = show({ height: 200 });
    view.tab().focus();
    view.rerender(<Fixture height={10} />);
    await expect.poll(view.state).toBe("true false");
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    view.tab().dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await nextFrames();
    expect(view.state()).toBe("true false");
  });

  it("帯を隠すとペインが高くなる配置で、帯は隠れたままになる", async () => {
    const onHidden = vi.fn();
    const view = render(<Stacked onHidden={onHidden} />);
    const state = () => view.container.querySelector("output")?.textContent;
    await expect.poll(state).toBe("true");
    await nextFrames();
    expect(state()).toBe("true");
    expect(onHidden).not.toHaveBeenCalledWith(false);
  });

  it("使わなくなると、行と帯を出す", async () => {
    const view = show({ height: 10 });
    await expect.poll(view.state).toBe("true true");
    view.rerender(<Fixture active={false} height={10} />);
    await expect.poll(view.state).toBe("false false");
  });

  it("実行の行を持たないペインは、何も隠さない", async () => {
    const { state } = show({ height: 10, withRow: false });
    await expect.poll(state).toBe("false false");
  });

  it("入力欄の行を測れないときは、帯を隠さない", async () => {
    const { state } = show({ height: 10, withEditor: false });
    await expect.poll(state).toBe("true false");
  });
});
