import { cleanup, render } from "@testing-library/react";
import { useMemo, useRef, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useTypingFit } from "./useTypingFit";

afterEach(cleanup);

type FixtureProps = {
  height: number;
  active?: boolean;
  /** false にすると、実行の行を持たないペインにする。 */
  withRow?: boolean;
  /** false にすると、入力欄に CodeMirror の要素を持たないペインにする。 */
  withEditor?: boolean;
};

/** 入力欄 100px（行の高さ 20px）と実行の行 40px を持つペインと、その外のタブの帯 */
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
              <div className="cm-line" style={{ lineHeight: "20px" }}>
                select 1;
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
  ])("高さ %ipx のペインでは、行と帯を隠すかが %s になる", async (height, expected) => {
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
