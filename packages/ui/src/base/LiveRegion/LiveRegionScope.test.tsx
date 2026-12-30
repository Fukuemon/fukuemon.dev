import { act, render, screen } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { describe, expect, it } from "vite-plus/test";

import { LiveRegion } from "./LiveRegion";
import { LiveRegionHostProvider, ModalLiveRegion, useLiveRegionHost } from "./LiveRegionScope";

type Announce = ReturnType<typeof useLiveRegionHost>["announce"];

function Host({
  onReady,
  onMount,
  modal = false,
}: {
  onReady?: (announce: Announce) => void;
  onMount?: (announce: Announce) => void;
  modal?: boolean;
}) {
  const { announce, host, outerAnnouncement } = useLiveRegionHost();
  useEffect(() => onReady?.(announce), [announce, onReady]);
  useEffect(() => onMount?.(announce), [announce, onMount]);
  return (
    <LiveRegionHostProvider host={host}>
      <div data-testid="outer">
        <LiveRegion announcement={outerAnnouncement} />
      </div>
      <div data-testid="modal">
        <ModalLiveRegion isOpen={modal} />
      </div>
    </LiveRegionHostProvider>
  );
}

const textsIn = (id: string) => {
  const root = screen.getByTestId(id);
  const of = (selector: string) =>
    [...root.querySelectorAll(`${selector} > span`)].map((span) => span.textContent);
  return { alert: of("[role=alert]"), status: of("output") };
};

function renderHost(modal = false) {
  let announce: Announce = () => undefined;
  const ready = (value: Announce) => {
    announce = value;
  };
  render(<Host modal={modal} onReady={ready} />);
  return () => announce;
}

describe("useLiveRegionHost", () => {
  it("同じ描画で届いた文は、全て 1 回ずつ読み上げの領域に入れ、次の描画では前の文を消す", () => {
    const announce = renderHost();
    act(() => {
      announce()("戻せません", "alert");
      announce()("読み込み直しました", "status");
      announce()("保存できません", "alert");
    });
    expect(textsIn("outer")).toStrictEqual({
      alert: ["戻せません", "保存できません"],
      status: ["読み込み直しました"],
    });
    act(() => announce()("次の文", "status"));
    expect(textsIn("outer")).toStrictEqual({ alert: [], status: ["次の文"] });
  });

  it("開いているモーダルには、同じ描画の 2 件が入る", () => {
    const announce = renderHost(true);
    act(() => {
      announce()("一", "alert");
      announce()("二", "alert");
    });
    expect(textsIn("modal").alert).toStrictEqual(["一", "二"]);
    expect(textsIn("outer").alert).toStrictEqual([]);
  });

  it("StrictMode の作り直しで同じ文を 2 回送っても、1 回だけ入れる", () => {
    const onMount = (announce: Announce) => {
      announce("開いた直後の文", "status");
      announce("開いた直後の失敗", "alert");
    };
    render(
      <StrictMode>
        <Host onMount={onMount} />
      </StrictMode>,
    );
    expect(textsIn("outer")).toStrictEqual({
      alert: ["開いた直後の失敗"],
      status: ["開いた直後の文"],
    });
  });
});
