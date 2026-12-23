import { describe, expect, it } from "vitest";

import { materialIdOf } from "./material-id";

describe("materialIdOf", () => {
  it.each([
    ["node-http", "node-http"],
    ["react-vite", "react-vite"],
    ["react-hono", "react-hono"],
    ["hono", "hono"],
    ["article-elements/node-pg", "article-elements.node-pg"],
    ["article-elements/node-server", "article-elements.node-server"],
    ["article-elements/oauth-code-flow", "article-elements.oauth-code-flow"],
  ])("%s の教材の ID は %s である", (id, materialId) => {
    expect(materialIdOf(id)).toBe(materialId);
  });
});
