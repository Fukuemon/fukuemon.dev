// @vitest-environment jsdom
import { createOutputLog } from "@fukuemon/node-runtime";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { createLogTerminal } from "../session/launch/log-terminal.adapter";
import { LogView } from "./LogView.container";
import { htmlElement } from "../../../shared/lib/present.logic";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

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
    });
    logTerminal.attach(
      {
        id: "server",
        output: createOutputLog(),
        write,
        resize: () => undefined,
        kill: () => undefined,
        exit: new Promise(() => undefined),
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
    }).toStrictEqual({ text: "12:03:04$node server.js", fields: 0, sent: [] });
    act(() => root.unmount());
    container.remove();
  });
});
