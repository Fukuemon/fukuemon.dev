// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { createStore } from "../store/store";
import { watchStandaloneTyping } from "./standalone-typing.adapter";
import { NOT_TYPING, type Typing } from "./typing";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("単独の画面の入力中の判定", () => {
  it("visualViewport の知らせが無くても、window の resize で判定し直す", () => {
    const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const input = document.body.appendChild(document.createElement("textarea"));
    input.focus();
    const store = createStore<Typing>(NOT_TYPING);
    const stop = watchStandaloneTyping(store);
    expect(store.getSnapshot().typing).toBe(true);

    viewport.height = 800;
    window.dispatchEvent(new Event("resize"));

    expect(store.getSnapshot()).toStrictEqual(NOT_TYPING);
    stop();
  });

  it("拡大中に閉じた値は、最後の知らせから 500ms 続くまで、入力中のままにする", () => {
    vi.useFakeTimers();
    const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const input = document.body.appendChild(document.createElement("textarea"));
    input.focus();
    const store = createStore<Typing>(NOT_TYPING);
    const stop = watchStandaloneTyping(store);

    Object.assign(viewport, { height: 400, scale: 2 });
    viewport.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(400);
    viewport.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(499);
    expect(store.getSnapshot().typing).toBe(true);

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toStrictEqual(NOT_TYPING);
    stop();
  });
});
