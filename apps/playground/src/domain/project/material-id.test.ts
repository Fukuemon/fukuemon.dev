import { describe, expect, it } from "vitest";

import { materialIdOf } from "./material-id";

describe("materialIdOf", () => {
  it.each([
    ["node-http", "node-http"],
    ["react-vite", "react-vite"],
    ["react-hono", "react-hono"],
    ["hono", "hono"],
    ["article-elements-playground-node-db/node-pg", "article-elements-playground-node-db.node-pg"],
    [
      "article-elements-playground-node/node-server",
      "article-elements-playground-node.node-server",
    ],
    [
      "article-elements-playground-node/oauth-code-flow",
      "article-elements-playground-node.oauth-code-flow",
    ],
  ])("%s の教材の ID は %s である", (id, materialId) => {
    expect(materialIdOf(id)).toBe(materialId);
  });
});
