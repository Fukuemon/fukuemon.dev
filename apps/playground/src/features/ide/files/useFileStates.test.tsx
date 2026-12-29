// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDraftFiles } from "../session/save/draft-files.adapter";
import { READ_DELAY_MS } from "./content-watch.adapter";
import { useFileStates } from "./useFileStates";

const BASE = { "index.js": "a", "src/app.js": "x" };
const UNSAVED: ReadonlySet<string> = new Set();

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(READ_DELAY_MS)));

describe("useFileStates", () => {
  it("元の中身に戻すと変更の印が消え、作ったファイルを消すと新規の印が消える", async () => {
    const { files } = createDraftFiles(BASE);
    const { result } = renderHook(() =>
      useFileStates({
        files,
        base: BASE,
        entries: files.tree.getSnapshot(),
        unsaved: UNSAVED,
      }),
    );
    await act(async () => {
      await files.write("index.js", "b");
      await files.write("src/new.js", "1");
    });
    await settle();
    const changed = Object.fromEntries(result.current);
    await act(async () => {
      await files.write("index.js", "a");
      await files.remove("src/new.js");
    });
    await settle();

    expect({ changed, restored: Object.fromEntries(result.current) }).toStrictEqual({
      changed: {
        "index.js": { unsaved: false, change: "change" },
        "src/new.js": { unsaved: false, change: "add" },
        src: { unsaved: false, change: "inner" },
      },
      restored: {},
    });
  });

  it("実行環境が無い間は印を返さない", () => {
    const { result } = renderHook(() =>
      useFileStates({ files: undefined, base: BASE, entries: [], unsaved: UNSAVED }),
    );
    expect(result.current.size).toBe(0);
  });
});
