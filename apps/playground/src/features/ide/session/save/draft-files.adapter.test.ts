import { ReadLimitError } from "@fukuemon/node-runtime";
import { describe, expect, it, vi } from "vitest";

import { createDraftFiles } from "./draft-files.adapter";
import { BYTES_PER_MB, SAVE_LIMIT, SAVE_READ } from "../../../../domain/project/save-rules.logic";

describe("createDraftFiles", () => {
  it("書くたびに onFilesChange を呼び、tree と changes で知らせる", async () => {
    const onFilesChange = vi.fn();
    const draft = createDraftFiles({ "index.js": "a" }, onFilesChange);
    const changes: (readonly string[])[] = [];
    const unsubscribe = draft.files.changes.subscribe((paths) => changes.push(paths));

    await draft.files.write("src/app.js", "hello");
    await draft.files.createDirectory("empty");
    await draft.files.rename("src/app.js", "src/main.js");
    await draft.files.remove("empty");

    const observed1 = await draft.files.exists("src/main.js");
    const observed2 = await draft.files.read("src/main.js");
    const observed3 = draft.files.tree.getSnapshot();
    const observed4 = [...changes];
    const observed5 = vi.mocked(onFilesChange).mock.lastCall;

    unsubscribe();
    await draft.files.write("index.js", "b");
    expect([observed1, observed2, observed3, observed4, observed5, changes.length]).toStrictEqual([
      true,
      "hello",
      [
        { path: "src", kind: "directory" },
        { path: "src/main.js", kind: "file" },
        { path: "index.js", kind: "file" },
      ],
      [["src/app.js"], ["empty"], ["src/app.js", "src/main.js"], ["empty"]],
      [
        {
          "index.js": "a",
          "src/main.js": "hello",
        },
      ],
      4,
    ]);
  });

  it("replace で表を丸ごと差し替え、変更のあったパスを知らせる", async () => {
    const onFilesChange = vi.fn();
    const draft = createDraftFiles({ "a.js": "1" }, onFilesChange);
    const changes: (readonly string[])[] = [];
    draft.files.changes.subscribe((paths) => changes.push(paths));

    draft.replace({ "b.js": "2" });
    expect([
      await draft.files.exists("a.js"),
      await draft.files.read("b.js"),
      changes,
      vi.mocked(onFilesChange).mock.lastCall,
    ]).toStrictEqual([false, "2", [["a.js", "b.js"]], [{ "b.js": "2" }]]);
  });

  it("readAll は exclude に当たるディレクトリを読まない", async () => {
    const draft = createDraftFiles({
      "index.js": "ok",
      "node_modules/pkg/index.js": "skip",
      ".git/config": "skip",
      "dist/out.js": "skip",
      ".env": "SECRET=1",
    });

    const entries = await draft.files.readAll(SAVE_READ);
    expect(entries.map((entry) => entry.path)).toStrictEqual([".env", "index.js"]);
  });

  it("readAll は 1 MB を超えるファイルと NUL を含むファイルの text を null にする", async () => {
    const overOneMb = "a".repeat(BYTES_PER_MB + 1);
    const exactOneMb = "b".repeat(BYTES_PER_MB);
    const draft = createDraftFiles({
      "exact.txt": exactOneMb,
      "large.txt": overOneMb,
      "nul.txt": "ab\0cd",
    });

    const entries = await draft.files.readAll({ exclude: [], maxBytes: BYTES_PER_MB });
    expect(entries).toStrictEqual([
      { path: "exact.txt", kind: "file", size: BYTES_PER_MB, text: exactOneMb },
      { path: "large.txt", kind: "file", size: BYTES_PER_MB + 1, text: null },
      { path: "nul.txt", kind: "file", size: 5, text: null },
    ]);
  });

  it("readAll は 1,000 個を超えると ReadLimitError で失敗する", async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i <= SAVE_LIMIT.files; i++) {
      files[`f${i}.txt`] = "x";
    }
    const draft = createDraftFiles(files);
    await expect(draft.files.readAll(SAVE_READ)).rejects.toBeInstanceOf(ReadLimitError);
  });

  it("readAll は UTF-8 のバイト数で 10 MB を超えると ReadLimitError で失敗する", async () => {
    const chunk = "あ".repeat(400_000);
    const files: Record<string, string> = {};
    for (let i = 0; i < 9; i++) {
      files[`jp-${i}.txt`] = chunk;
    }
    const draft = createDraftFiles(files);
    await expect(draft.files.readAll(SAVE_READ)).rejects.toBeInstanceOf(ReadLimitError);
  });
});
