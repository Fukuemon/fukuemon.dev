import { isEmbedId, playgroundProjectSchema } from "@fukuemon/playground-project";
import { describe, expect, it } from "vitest";

import { nodeDefaultProject, sqlDefaultProject } from "../project/defaults";
import { honoProject } from "./hono";
import { reactHonoProject } from "./react-hono";
import { reactViteProject } from "./react-vite";
import {
  findSample,
  honoSample,
  nodeHttpSample,
  reactHonoSample,
  reactViteSample,
  postgresqlSample,
  SAMPLES,
  sampleUrl,
  storageScopeOf,
} from "./samples";

describe("サンプル", () => {
  it.each([
    ["React（Vite）", reactViteProject],
    ["React と Hono", reactHonoProject],
    ["Hono", honoProject],
  ])("%s のプロジェクトは、プロジェクトの schema に合う", (_, project) => {
    expect(playgroundProjectSchema.safeParse(project).success).toBe(true);
  });

  it("Node の HTTP サーバーと PostgreSQL は、サンプルを足す前の既定のプロジェクトを開く", () => {
    expect([nodeHttpSample.project, postgresqlSample.project]).toStrictEqual([
      nodeDefaultProject,
      sqlDefaultProject,
    ]);
  });

  it.each([reactViteSample, reactHonoSample, honoSample])(
    "$name の保存のキーの後ろの部分は、埋め込みの ID の形に合わない",
    (sample) => {
      expect(isEmbedId(sample.storageScope ?? "")).toBe(false);
    },
  );
});

describe("findSample", () => {
  it.each([
    ["react-vite", reactViteSample],
    ["react-hono", reactHonoSample],
    ["hono", honoSample],
    ["node-http", nodeHttpSample],
    ["postgresql", postgresqlSample],
    ["unknown", undefined],
  ])("%s では、そのサンプルを返す", (id, expected) => {
    expect(findSample(id)).toBe(expected);
  });
});

describe("sampleUrl", () => {
  it("一覧のページのリンクと同じ URL を、一覧と同じ順に返す", () => {
    expect(SAMPLES.map(sampleUrl)).toStrictEqual([
      "/code/?runtimes=node&sample=react-vite",
      "/code/?runtimes=node&sample=react-hono",
      "/code/?runtimes=node&sample=hono",
      "/code/?runtimes=node&sample=node-http",
      "/code/?runtimes=sql&sample=postgresql",
    ]);
  });
});

describe("storageScopeOf", () => {
  it.each([["?sample=unknown"], ["?project=a/b?x=1"]])(
    "%s では、プロジェクトを開けないので、保存のキーを決めない",
    (search) => {
      expect(storageScopeOf(search)).toBeUndefined();
    },
  );
});
