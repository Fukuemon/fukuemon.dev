import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";
import { tokenColor } from "../../test/token-color";

import { IconButton } from "../IconButton/IconButton";
import { Tabs } from "./Tabs";
import * as stories from "./Tabs.stories";
import { htmlElement, present } from "../../test/present";

const { Closable, Fixed, Flush, Compact, HiddenSelection } = composeStories(stories);

const face = (element: HTMLElement) => getComputedStyle(element).backgroundColor;

/** 何も塗らない要素の背景の色。選択していないタブの面は、塗らずに下の面を見せる */
const unpainted = () => {
  const probe = document.createElement("div");
  document.body.append(probe);
  const color = face(probe);
  probe.remove();
  return color;
};

describe("Tabs", () => {
  it("flush のパネルは Tab のキーの順に入らず、タブの次に中身へ移る", async () => {
    render(<Flush />);
    const panel = screen.getByRole("tabpanel");
    expect(panel).not.toHaveAttribute("tabindex");
    expect(getComputedStyle(panel).paddingTop).toBe("0px");
    await userEvent.click(screen.getByRole("tab", { name: "index.ts" }));
    await userEvent.tab();
    expect(screen.getByRole("textbox", { name: "index.ts の中身" })).toHaveFocus();
  });

  it("padded のパネルは Tab のキーの順に入る", async () => {
    render(<Fixed />);
    await userEvent.click(screen.getByRole("tab", { name: "ヘッダ" }));
    await userEvent.tab();
    expect(screen.getByRole("tabpanel")).toHaveFocus();
  });

  it("選択中の印を出さないときは、どのタブも選択中と伝えず、Tab のキーは選んだタブに止まる", async () => {
    render(<HiddenSelection />);
    const tabs = screen.getAllByRole("tab");
    expect(screen.queryAllByRole("tab", { selected: true })).toHaveLength(0);
    expect(tabs.map((tab) => tab.tabIndex)).toStrictEqual([0, -1, -1]);
    const [first, second] = tabs.map((tab) => htmlElement(tab));
    const marks = (tab: HTMLElement) => ({
      color: getComputedStyle(tab).color,
      face: face(present(tab.parentElement)),
      indicator: present(tab.parentElement).querySelector("span[aria-hidden]"),
    });
    expect(marks(present(first))).toStrictEqual(marks(present(second)));
    expect(marks(present(first)).indicator).toBeNull();
  });

  it("左右の矢印のキーで隣のタブへ移って選び、端から反対の端へ回る", async () => {
    render(<Fixed />);
    await userEvent.click(screen.getByRole("tab", { name: "ヘッダ" }));
    await userEvent.keyboard("{ArrowRight}");
    const body = screen.getByRole("tab", { name: "本文" });
    expect(body).toHaveFocus();
    expect(body).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("本文");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Cookie" })).toHaveFocus();
  });

  it("Home と End で端のタブへ移る。選んでいないタブは Tab のキーの順に入らない", async () => {
    render(<Fixed />);
    await userEvent.click(screen.getByRole("tab", { name: "ヘッダ" }));
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Cookie" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "ヘッダ" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "本文" })).toHaveAttribute("tabindex", "-1");
    await userEvent.tab();
    expect(screen.getByRole("tabpanel")).toHaveFocus();
  });

  it("閉じられるタブは、Delete のキーで閉じ、隣のタブを選ぶ", async () => {
    render(<Closable />);
    const first = screen.getByRole("tab", { name: "index.ts" });
    expect(first).toHaveAttribute("aria-keyshortcuts", "Delete");
    await userEvent.click(first);
    await userEvent.keyboard("{Delete}");
    expect(screen.queryByRole("tab", { name: "index.ts" })).toBeNull();
    expect(screen.getByRole("tab", { name: "server.ts" })).toHaveAttribute("aria-selected", "true");
    expect(document.body).toHaveFocus();
  });

  it("選んでいないタブの閉じるボタンをマウスで押すと、フォーカスを動かさずにタブを閉じる", async () => {
    const { container } = render(<Closable />);
    const first = screen.getByRole("tab", { name: "index.ts" });
    await userEvent.click(first);
    await userEvent.click(
      htmlElement(container.querySelector('[aria-label="server.ts を閉じる"]')),
    );
    expect(screen.queryByRole("tab", { name: "server.ts" })).toBeNull();
    expect(first).toHaveFocus();
  });

  it("選んでいるタブの閉じるボタンをマウスで押すと、隣のタブを選び、フォーカスは残さない", async () => {
    const { container } = render(<Closable />);
    await userEvent.click(screen.getByRole("tab", { name: "index.ts" }));
    await userEvent.click(htmlElement(container.querySelector('[aria-label="index.ts を閉じる"]')));
    expect(screen.getByRole("tab", { name: "server.ts" })).toHaveAttribute("aria-selected", "true");
    expect(document.body).toHaveFocus();
  });

  it("閉じられるタブは、中ボタンのクリックで閉じ、閉じられないタブは閉じない", async () => {
    const { unmount } = render(<Closable />);
    await userEvent.click(screen.getByRole("tab", { name: "index.ts" }), { button: "middle" });
    expect(screen.queryByRole("tab", { name: "index.ts" })).toBeNull();
    unmount();
    render(<Fixed />);
    const [first] = screen.getAllByRole("tab");
    await userEvent.click(present(first), { button: "middle" });
    expect(screen.getAllByRole("tab").length).toBeGreaterThan(0);
  });

  it("閉じるボタンを押すとタブを閉じる。タブと閉じるボタンは 44 px の高さで押せる", async () => {
    const { container } = render(<Closable />);
    const tab = screen.getByRole("tab", { name: "server.ts" });
    const close = container.querySelector<HTMLButtonElement>('[aria-label="server.ts を閉じる"]');
    expect(close).not.toBeNull();
    expect(tab.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const rect = present(close).getBoundingClientRect();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
    await userEvent.click(present(close));
    expect(screen.queryByRole("tab", { name: "server.ts" })).toBeNull();
  });

  it("density を compact にすると、タブは 32 px、閉じるボタンは 28 px で押せ、筆の線は 3px になる（apps/playground/adr/dense-text-and-targets.md）", () => {
    render(<Compact />);
    const tab = htmlElement(screen.getAllByRole("tab")[0]);
    expect(tab.getBoundingClientRect().height).toBe(32);
    expect(getComputedStyle(tab).fontSize).toBe("13px");
    const close = tab.parentElement?.querySelector("button[aria-hidden]");
    expect(close?.getBoundingClientRect().height).toBe(28);
    const stroke = tab.parentElement?.querySelector("span[aria-hidden]");
    expect(stroke?.getBoundingClientRect().height).toBe(3);
  });

  it("density を compact にすると、タブのフォーカスの輪をタブの内側に引く（packages/ui/adr/inset-focus-ring.md）", async () => {
    render(<Compact />);
    await userEvent.tab();
    const focused = present(document.activeElement);
    expect(focused).toHaveAttribute("role", "tab");
    expect(getComputedStyle(focused).outlineOffset).toBe("-2px");
  });

  it("end の操作は、タブの並びの外の右に置き、並びと操作の下に罫を通す", () => {
    const items = Compact.args.items ?? [];
    render(
      <Tabs
        density="compact"
        end={<button type="button">ヘルプ</button>}
        items={items}
        label="開いたファイル"
        onSelect={() => {}}
        selectedId={items[0]?.id ?? ""}
      />,
    );
    const tablist = screen.getByRole("tablist");
    const help = screen.getByRole("button", { name: "ヘルプ" });
    expect(tablist.contains(help)).toBe(false);
    const band = htmlElement(tablist.parentElement);
    expect(band.contains(help)).toBe(true);
    expect(getComputedStyle(band).borderBottomWidth).toBe("1px");
    expect(getComputedStyle(tablist).borderBottomWidth).toBe("0px");
    expect(help.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      tablist.getBoundingClientRect().right,
    );
  });

  it("band が subtle のときは、タブの帯を薄い面で塗り、選んだタブだけをペインの面にする", () => {
    const items = Compact.args.items ?? [];
    render(
      <Tabs
        band="subtle"
        density="compact"
        items={items}
        label="開いたファイル"
        onSelect={() => {}}
        selectedId={items[0]?.id ?? ""}
      />,
    );
    const [selected, other] = screen.getAllByRole("tab").map(htmlElement);
    expect({
      band: face(screen.getByRole("tablist")),
      selected: face(htmlElement(present(selected).parentElement)),
      other: face(htmlElement(present(other).parentElement)),
    }).toStrictEqual({
      band: tokenColor("surface-pane-subtle"),
      selected: tokenColor("surface-pane"),
      other: unpainted(),
    });
    expect(tokenColor("surface-pane-subtle")).not.toBe(tokenColor("surface-pane"));
  });

  it("band が subtle で end を渡したときは、タブの並びと操作を包む帯を薄い面で塗り、compact の操作の hover の面を 1 段濃い surface-ground にする", async () => {
    const items = Compact.args.items ?? [];
    render(
      <Tabs
        band="subtle"
        density="compact"
        end={
          <IconButton density="compact" icon={<span aria-hidden="true">?</span>} label="ヘルプ" />
        }
        items={items}
        label="開いたファイル"
        onSelect={() => {}}
        selectedId={items[0]?.id ?? ""}
      />,
    );
    const band = htmlElement(screen.getByRole("tablist").parentElement);
    const ground = tokenColor("surface-ground");
    expect(face(band)).toBe(tokenColor("surface-pane-subtle"));
    expect(ground).not.toBe(face(band));
    const help = screen.getByRole("button", { name: "ヘルプ" });
    await userEvent.hover(help);
    await expect.poll(() => face(help)).toBe(ground);
  });

  it.each([
    ["右の操作が無い", undefined],
    ["右の操作がある", <span key="end">操作</span>],
  ])(
    "%sタブに toastAvoid を渡すと tablist にだけ data-toast-avoid を付け、渡さないと付けない",
    (_, end) => {
      const view = (toastAvoid?: "bottom") => (
        <Tabs
          end={end}
          items={[{ id: "a", label: "a", content: "a の中身" }]}
          label="例"
          onSelect={() => {}}
          selectedId="a"
          toastAvoid={toastAvoid}
        />
      );
      const attributed = () => [...document.querySelectorAll('[data-toast-avoid="bottom"]')];
      const { rerender } = render(view("bottom"));
      expect(attributed()).toStrictEqual([screen.getByRole("tablist")]);
      rerender(view());
      expect(attributed()).toStrictEqual([]);
    },
  );

  it("mark を渡すと tablist に目印を付け、渡さないと付けない", () => {
    const items = [{ id: "a", label: "A", content: <p>A</p> }];
    const { container, rerender } = render(
      <Tabs
        items={items}
        label="タブ"
        mark={{ "data-element": "ファイルのタブ", "data-kind": "操作" }}
        onSelect={() => {}}
        selectedId="a"
        testId="tabs"
      />,
    );
    expect(screen.getByTestId("tabs")).toHaveAttribute("data-element", "ファイルのタブ");
    expect(screen.getByTestId("tabs")).toHaveAttribute("data-kind", "操作");

    rerender(<Tabs items={items} label="タブ" onSelect={() => {}} selectedId="a" />);
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});

describe("Tabs の段の送り", () => {
  const NAMES = ["ログ", "コンソール", "ネットワーク", "ターミナル", "SQL", "ER 図"];
  const view = (selectedId: string, { count = "", revealKey = 0, width = 200 } = {}) => (
    <div style={{ width }}>
      <div style={{ height: "200vh" }} />
      <Tabs
        density="compact"
        items={NAMES.map((id) => ({
          id,
          label: id === "コンソール" ? `${id}${count}` : id,
          content: null,
        }))}
        label="パネル"
        onSelect={() => {}}
        revealKey={revealKey}
        selectedId={selectedId}
      />
    </div>
  );
  const list = () => screen.getByRole("tablist");
  const visible = (name: string) => {
    const outer = list().getBoundingClientRect();
    const tab = screen.getByRole("tab", { name }).getBoundingClientRect();
    return tab.left >= outer.left - 0.5 && tab.right <= outer.right + 0.5;
  };

  it("開いた時に隠れている選んだタブを、ページを送らず、段だけを送って見せる", () => {
    render(view("ER 図"));
    expect(visible("ER 図")).toBe(true);
    expect(list().scrollLeft).toBeGreaterThan(0);
    expect(window.scrollY).toBe(0);
  });

  it("全体が見えているタブを選んでも、段を送らない", () => {
    const { rerender } = render(view("ログ"));
    rerender(view("コンソール"));
    expect(list().scrollLeft).toBe(0);
  });

  it("手で送った後は、文が変わっても戻さず、選ぶタブか revealKey が変わると送り直す", () => {
    const { rerender } = render(view("ログ"));
    list().scrollLeft = 1000;
    rerender(view("ログ", { count: "（1）" }));
    expect(visible("ログ")).toBe(false);

    rerender(view("ログ", { count: "（1）", revealKey: 1 }));
    expect(visible("ログ")).toBe(true);

    list().scrollLeft = 1000;
    rerender(view("ターミナル", { count: "（1）", revealKey: 1 }));
    expect(visible("ターミナル")).toBe(true);
  });

  it("手で送っていなければ、前のタブの文が長くなっても、選んだタブを見せ続ける", () => {
    const { rerender } = render(view("ER 図"));
    rerender(view("ER 図", { count: "（100）" }));
    expect(visible("ER 図")).toBe(true);
  });

  const frames = () =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  it("描き直さずに段の幅を狭い、広い、狭いと変えても、選んだタブを見せ続ける", async () => {
    render(view("ER 図"));
    const box = htmlElement(list().closest("[style]"));
    for (const width of [200, 800, 200]) {
      box.style.width = `${width}px`;
      await frames();
      expect(visible("ER 図")).toBe(true);
    }
  });

  it("件数が付いたり消えたりしても、選んだタブを見せ続ける", () => {
    const { rerender } = render(view("ER 図"));
    for (const count of ["（100）", "", "（100）"]) {
      rerender(view("ER 図", { count }));
      expect(visible("ER 図")).toBe(true);
    }
  });
});
