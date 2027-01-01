import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { LiveRegion } from "./LiveRegion";

function hiddenStyle(element: Element | null | undefined) {
  if (!element) return undefined;
  const { position, width, height, overflow } = getComputedStyle(element);
  return { position, width, height, overflow };
}

describe("LiveRegion", () => {
  it("文言が無いときも、alert と status の要素を画面に出さずに置く", () => {
    render(<LiveRegion />);
    const alert = screen.getByRole("alert");
    const status = screen.getByRole("status");
    expect({
      alert: alert.textContent,
      status: status.textContent,
      hidden: hiddenStyle(alert.parentElement),
    }).toStrictEqual({
      alert: "",
      status: "",
      hidden: { position: "absolute", width: "1px", height: "1px", overflow: "hidden" },
    });
  });

  it("緊急度が alert の文言は alert の要素に、status の文言は status の要素に入れる", () => {
    const { rerender } = render(
      <LiveRegion announcement={{ id: 1, text: "戻せませんでした", urgency: "alert" }} />,
    );
    expect([
      screen.getByRole("alert").textContent,
      screen.getByRole("status").textContent,
    ]).toStrictEqual(["戻せませんでした", ""]);
    rerender(<LiveRegion announcement={{ id: 2, text: "読み込み直します", urgency: "status" }} />);
    expect([
      screen.getByRole("alert").textContent,
      screen.getByRole("status").textContent,
    ]).toStrictEqual(["", "読み込み直します"]);
  });

  it("同じ緊急度の 2 件は、行を分けて並べる", () => {
    render(
      <LiveRegion
        announcement={[
          { id: 1, text: "戻せません", urgency: "alert" },
          { id: 2, text: "保存できません", urgency: "alert" },
        ]}
      />,
    );
    expect(screen.getByRole("alert").innerText.trim().split(/\n+/u)).toStrictEqual([
      "戻せません",
      "保存できません",
    ]);
  });

  it("同じ文言でも id が変われば、文言の要素を入れ直す", () => {
    const { rerender } = render(
      <LiveRegion announcement={{ id: 1, text: "戻せませんでした", urgency: "alert" }} />,
    );
    const region = screen.getByRole("alert");
    const before = region.firstElementChild;
    rerender(<LiveRegion announcement={{ id: 2, text: "戻せませんでした", urgency: "alert" }} />);
    expect({
      sameRegion: screen.getByRole("alert") === region,
      replaced: region.firstElementChild !== before,
      text: region.textContent,
    }).toStrictEqual({ sameRegion: true, replaced: true, text: "戻せませんでした" });
  });
});

describe("LiveRegion のページへのはみ出し", () => {
  it("画面の高さいっぱいの中身の後に置いても、ページは送れるようにならない", () => {
    render(
      <>
        <div style={{ height: "100dvh" }} />
        <LiveRegion />
      </>,
    );
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(
      document.documentElement.clientHeight,
    );
  });
});
