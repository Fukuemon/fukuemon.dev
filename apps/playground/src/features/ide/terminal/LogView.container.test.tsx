// @vitest-environment jsdom
import { createOutputLog } from "@fukuemon/node-runtime";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { createLogTerminal } from "../session/launch/log-terminal.adapter";
import { LogView } from "./LogView.container";
import { htmlElement } from "../../../shared/lib/present.logic";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** ブラウザが style に持つ形の色。 */
const cssColor = (color: string) => {
  const element = document.createElement("span");
  element.style.color = color;
  return element.style.color;
};

const hexColor = (...channels: number[]) =>
  `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;

// constraint: jsdom は ResizeObserver を持たない
vi.stubGlobal("ResizeObserver", function () {
  return { observe: () => undefined, disconnect: () => undefined };
});

describe("LogView", () => {
  it("出力を時刻つきの行で出し、文字のキーを押してもシェルに何も入力しない", () => {
    const write = vi.fn();
    const output = createOutputLog();
    const logTerminal = createLogTerminal(undefined, { now: () => new Date(0).setHours(12, 3, 4) });
    logTerminal.attachShell({
      id: "shell",
      output,
      write,
      resize: () => undefined,
      kill: () => undefined,
      exit: new Promise(() => undefined),
      hasListened: () => false,
      listenedPorts: () => [],
    });
    logTerminal.attach(
      {
        id: "server",
        output: createOutputLog(),
        write,
        resize: () => undefined,
        kill: () => undefined,
        exit: new Promise(() => undefined),
        hasListened: () => false,
        listenedPorts: () => [],
      },
      "node server.js",
    );
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    act(() =>
      root.render(
        <LogView
          log={logTerminal.log}
          theme={{ name: "dark", type: "dark", colors: {}, tokenColors: [] }}
        />,
      ),
    );
    const view = htmlElement(container.querySelector('[role="log"]'));
    act(() => {
      view.focus();
      view.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
      view.dispatchEvent(new KeyboardEvent("keypress", { key: "a", bubbles: true }));
    });
    expect({
      text: view.textContent,
      fields: view.querySelectorAll("input, textarea, [contenteditable]").length,
      sent: write.mock.calls,
      live: view.getAttribute("aria-live"),
      name: view.getAttribute("aria-label"),
    }).toStrictEqual({
      text: "12:03:04$node server.js",
      fields: 0,
      sent: [],
      live: "off",
      name: "出力",
    });
    act(() => root.unmount());
    container.remove();
  });

  it("ANSI の色をテーマの色と 256 色の表の色にし、失敗の行に ! を出す", async () => {
    const output = createOutputLog();
    output.append(
      "\u001B[31mred\u001B[1mbold\u001B[0;38;5;9;44mnine\u001B[0;1;38;5;1;48;5;196mpalette\u001B[0;48;5;232mstart\u001B[48;5;255mend\n",
    );
    const logTerminal = createLogTerminal();
    logTerminal.attach(
      {
        id: "server",
        output,
        write: () => undefined,
        resize: () => undefined,
        kill: () => undefined,
        exit: Promise.resolve(1),
        hasListened: () => false,
        listenedPorts: () => [],
      },
      "node server.js",
    );
    await Promise.resolve();
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    const colors = {
      "terminal.ansiRed": "maroon",
      "terminal.ansiBrightRed": "olive",
      "terminal.ansiBlue": "navy",
    };
    act(() =>
      root.render(
        <LogView
          log={logTerminal.log}
          theme={{ name: "dark", type: "dark", colors, tokenColors: [] }}
        />,
      ),
    );
    const line = (kind: string) =>
      htmlElement(container.querySelector(`[data-kind-of-line="${kind}"]`));
    expect({
      spans: [...line("output").querySelectorAll<HTMLElement>("span span")].map((span) => [
        span.textContent,
        span.style.color,
        span.style.backgroundColor,
      ]),
      mark: line("error").querySelector("svg title")?.textContent,
    }).toStrictEqual({
      spans: [
        ["red", "maroon", ""],
        ["bold", "olive", ""],
        ["nine", "olive", "navy"],
        ["palette", "olive", cssColor(hexColor(255, 0, 0))],
        ["start", "", cssColor(hexColor(8, 8, 8))],
        ["end", "", cssColor(hexColor(238, 238, 238))],
      ],
      mark: "エラー",
    });
    act(() => root.unmount());
    container.remove();
  });
});
