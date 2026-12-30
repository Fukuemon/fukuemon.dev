import { type PlaygroundProject, playgroundConfigSchema } from "@fukuemon/playground-project";

import config from "../../../../../materials/samples/hono/playground.json";

const SAMPLE_DIR = "../../../../../materials/samples/hono/";

// constraint: 除くのは playground.json、source.json、*.test.* と、npm ci が作る node_modules だけにする。ほかを除くと、置いたファイルが訪問者に届かないことに気づけない
const sources = import.meta.glob<string>(
  [
    "../../../../../materials/samples/hono/**",
    "!**/playground.json",
    "!**/source.json",
    "!**/*.test.*",
    "!**/node_modules/**",
  ],
  { query: "?raw", import: "default", eager: true },
);

const files = Object.fromEntries(
  Object.entries(sources).map(([path, content]) => [path.slice(SAMPLE_DIR.length), content]),
);

const settings = playgroundConfigSchema.parse(config);
if (settings.tool !== "node") throw new Error("Hono のサンプルの tool は node にする");

/** Hono の HTTP サーバーを、Node.js で動かすプロジェクト。ファイルは materials/samples/hono/ にある。ファイルを保存すると、node --watch がサーバーを起動し直す。 */
export const honoProject = {
  ...settings,
  version: "sample-1",
  files,
} satisfies PlaygroundProject;
