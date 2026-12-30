import { describe, expect, it } from "vitest";

import { nodeArticlePanes } from "./article-panes.logic";

describe("nodeArticlePanes", () => {
  it.each([
    ["DB を使わない教材", false, ["editor", "preview", "log", "terminal"]],
    ["DB を使う教材", true, ["editor", "preview", "log", "terminal", "sql"]],
  ])("%sは、使えるペインを知らせる", (_, database, ids) => {
    expect(nodeArticlePanes(database)).toStrictEqual(ids.map((id) => ({ id, available: true })));
  });
});
