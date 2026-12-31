import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { cdp, page } from "vitest/browser";

import {
  fakeRuntime,
  fakeRuntimeFiles,
  fakeShellTerminal,
} from "../features/ide/session/fake-session.adapter";
import { SaveButton } from "../shared/page-header/SaveButton";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);

const found = (element: Element | null | undefined) => {
  if (!element) throw new Error("要素が無い");
  return element;
};

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);
const rect = (element: Element) => element.getBoundingClientRect();
const style = (element: Element, pseudo?: string) => getComputedStyle(element, pseudo);

/** CSS の色の指定を、computed の形に直す。 */
const computed = (value: string) => {
  const probe = document.body.appendChild(document.createElement("span"));
  probe.style.color = value;
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved;
};

/** 要素の中心から上下と左右へ 1px ずつ調べて、その要素に当たる点が続く範囲の端。 */
const touchRange = (element: Element) => {
  const { left, top, width, height } = rect(element);
  const [x, y] = [left + width / 2, top + height / 2];
  const reach = (dx: number, dy: number) => {
    let step = 0;
    while (
      step < 100 &&
      element.contains(document.elementFromPoint(x + dx * (step + 1), y + dy * (step + 1)))
    ) {
      step += 1;
    }
    return step;
  };
  return {
    left: x - reach(-1, 0),
    right: x + reach(1, 0),
    top: y - reach(0, -1),
    bottom: y + reach(0, 1),
  };
};

const touchSize = (element: Element) => {
  const { left, right, top, bottom } = touchRange(element);
  return { width: right - left + 1, height: bottom - top + 1 };
};

const openEdited = async (width: number, height: number) => {
  await page.viewport(width, height);
  const files = fakeRuntimeFiles({
    tree: createStore([{ path: "index.js", kind: "file" as const }]),
    read: async () => "// edited\n",
  });
  await renderNode({
    session: nodeSession({
      runtime: createStore(
        Promise.resolve({
          kind: "running" as const,
          runtime: fakeRuntime({ files }),
          log: createStore([]),
          terminal: fakeShellTerminal(),
        }),
      ),
    }),
  });
  await waitFor(() => byId("diff"));
  await document.fonts.ready;
};

const header = () => found(byId("run").closest("header"));
const selectedTab = () => screen.getByRole("tab", { name: "index.js" });
const indicator = () => found(selectedTab().previousElementSibling);

describe("「実行」", () => {
  it.each([
    [320, 700, true],
    [374, 700, true],
    [375, 700, false],
    [390, 844, false],
    [844, 390, false],
    [1280, 800, false],
  ] as const)(
    "%d×%d では 32px で 44px 以上を押せて、374px 以下は三角だけにする",
    async (width, height, iconOnly) => {
      await openEdited(width, height);
      const run = byId("run");
      const svg = found(run.querySelector("svg"));
      const label = found(svg.nextElementSibling);
      const size = touchSize(run);

      expect({
        height: style(run).height,
        font: style(run).fontSize,
        icon: style(svg).width,
        buttonWidth32: rect(run).width === 32,
        labelHidden: rect(label).width === 1,
        clip: style(label).clipPath,
        touch: size.width >= 44 && size.height >= 44,
      }).toStrictEqual({
        height: "32px",
        font: "13px",
        icon: "16px",
        buttonWidth32: iconOnly,
        labelHidden: iconOnly,
        clip: iconOnly ? "inset(50%)" : "none",
        touch: true,
      });
    },
  );
});

describe("狭い配置の 2 つの帯", () => {
  it.each([
    [320, 700],
    [390, 844],
  ] as const)("%d×%d で、同じ面でつながり、教材名の帯は 48px になる", async (width, height) => {
    await openEdited(width, height);
    const files = found(screen.getByRole("tablist", { name: "開いたファイル" }).parentElement);

    expect({
      height: rect(header()).height,
      same: style(header()).backgroundColor === style(files).backgroundColor,
      face: style(header()).backgroundColor === computed("var(--app-color-surface-pane-subtle)"),
      gap: rect(files).top - rect(header()).bottom,
    }).toStrictEqual({ height: 48, same: true, face: true, gap: 0 });
  });

  it("選んだタブは上の角を 6px で丸め、下の線はまっすぐな 2px にする", async () => {
    await openEdited(390, 844);
    const tab = found(selectedTab().parentElement);

    expect({
      radius: style(tab, "::before").borderTopLeftRadius,
      line: style(indicator()).height,
      mask: style(indicator()).maskImage,
      touch: rect(selectedTab()).height,
    }).toStrictEqual({ radius: "6px", line: "2px", mask: "none", touch: 44 });
  });

  it.each([320, 390])(
    "幅 %dpx で、「保存」と「差分」は丸い黒い字で、12px 以上空けて 1 段に並ぶ",
    async (width) => {
      await openEdited(width, 700);
      const [save, diff] = [byId("save"), byId("diff")];
      const help = screen.getByRole("button", { name: "エディタの操作のヘルプ" });

      expect({
        shape: [save, diff].map((button) => [
          style(button).borderTopLeftRadius,
          style(button).color === computed("var(--app-color-text)"),
        ]),
        gap: rect(diff).left - rect(save).right >= 12,
        oneRow: rect(help).top < rect(selectedTab()).bottom,
      }).toStrictEqual({
        shape: [
          ["9999px", true],
          ["9999px", true],
        ],
        gap: true,
        oneRow: true,
      });
    },
  );

  it("保存に失敗した「保存」は、薄い枠でなく赤い枠を出す", async () => {
    await page.viewport(390, 844);
    render(
      <div data-narrow-layout>
        <SaveButton done={false} failed onSave={() => undefined} pending={false} />
      </div>,
    );

    expect(style(byId("save")).boxShadow).toContain(computed("var(--app-color-danger)"));
  });
});

describe("狭い配置のファイルの一覧", () => {
  const openDrawer = async (width: number, height: number) => {
    await openEdited(width, height);
    fireEvent.click(byId("file-picker"));
    return byId("file-drawer");
  };
  const corners = (element: Element) => {
    const {
      borderTopLeftRadius,
      borderTopRightRadius,
      borderBottomRightRadius,
      borderBottomLeftRadius,
    } = style(element);
    return [
      borderTopLeftRadius,
      borderTopRightRadius,
      borderBottomRightRadius,
      borderBottomLeftRadius,
    ];
  };

  it("右の 2 つの角を 26px で丸め、筆の線を出さない", async () => {
    const drawer = await openDrawer(390, 844);

    expect({
      corners: corners(drawer),
      stroke: style(found(drawer.firstElementChild)).display,
    }).toStrictEqual({ corners: ["0px", "26px", "26px", "0px"], stroke: "none" });
  });

  it("幅 48rem 以上の低い画面では、角と筆の線を変えない", async () => {
    const drawer = await openDrawer(844, 390);

    expect({
      corners: corners(drawer),
      stroke: style(found(drawer.firstElementChild)).display,
    }).toStrictEqual({ corners: ["0px", "0px", "0px", "0px"], stroke: "block" });
  });
});

describe("幅 1280px の配置", () => {
  it("「実行」は狭い配置と同じ大きさで、帯、タブ、「保存」「差分」は変わらない", async () => {
    await openEdited(1280, 800);

    expect({
      run: [style(byId("run")).height, style(byId("run")).fontSize],
      band: rect(header()).height,
      radius: style(found(selectedTab().parentElement), "::before").borderTopLeftRadius,
      masked: style(indicator()).maskImage !== "none",
      buttons: [byId("save"), byId("diff")].map((button) => [
        style(button).borderTopLeftRadius,
        style(button).color === computed("var(--app-color-primary)"),
      ]),
    }).toStrictEqual({
      run: ["32px", "13px"],
      band: 54,
      radius: "0px",
      masked: true,
      buttons: [
        ["6px", true],
        ["6px", true],
      ],
    });
  });
});

// constraint: cdp() の型に send() が付くのはプロバイダの型を読み込んだときだけで、このプロジェクトの tsc では付かない
const canSend = (
  session: unknown,
): session is { send: (method: string, params: object) => Promise<unknown> } =>
  typeof session === "object" && session !== null && "send" in session;

describe("forced-colors: active の狭い配置", () => {
  const emulate = (value: "active" | "none") => {
    const session: unknown = cdp();
    if (!canSend(session)) throw new Error("CDP のセッションが send を持たない");
    return session.send("Emulation.setEmulatedMedia", {
      features: [{ name: "forced-colors", value }],
    });
  };
  afterEach(() => emulate("none"));

  it("選んだタブの線と、3 つのボタンの枠が見える", async () => {
    await emulate("active");
    await openEdited(390, 844);
    const background = style(document.body).backgroundColor;

    expect({
      tab: style(indicator()).backgroundColor !== background,
      buttons: ["run", "save", "diff"].map((id) => [
        style(byId(id)).borderTopStyle,
        style(byId(id)).borderTopWidth,
        style(byId(id)).borderTopColor !== background,
      ]),
      touch: touchSize(byId("run")).height >= 44,
    }).toStrictEqual({
      tab: true,
      buttons: [
        ["solid", "1px", true],
        ["solid", "1px", true],
        ["solid", "1px", true],
      ],
      touch: true,
    });
  });

  it.each([
    [320, 700],
    [374, 700],
    [390, 844],
    [844, 390],
    [1280, 800],
  ] as const)(
    "%d×%d でも「実行」は「…」を覆わず、どちらも 44px 以上を押せる",
    async (width, height) => {
      await emulate("active");
      await openEdited(width, height);
      const run = byId("run");
      const menu = byId("menu");
      const size = touchSize(run);
      const gap = rect(menu).left - touchRange(run).right;
      console.info(`touch ${width}: ${size.width}x${size.height}, gap ${gap}`);

      expect({
        width: size.width >= 44,
        height: size.height >= 44,
        menuWidth: touchSize(menu).width >= 44,
        apart: gap > 0,
      }).toStrictEqual({ width: true, height: true, menuWidth: true, apart: true });
    },
  );
});
