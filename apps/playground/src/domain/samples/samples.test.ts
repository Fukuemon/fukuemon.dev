import { isEmbedId, playgroundProjectSchema } from "@fukuemon/playground-project";
import { describe, expect, it } from "vitest";

import { nodeDefaultProject, sqlDefaultProject } from "../project/defaults";
import { honoProject } from "./hono";
import { reactHonoProject } from "./react-hono";
import { reactViteProject } from "./react-vite";
import { NODE_SAMPLE_IDS } from "./sample-ids";
import {
  findSample,
  honoSample,
  nodeHttpSample,
  reactHonoSample,
  reactViteSample,
  postgresqlSample,
  SAMPLES,
  SAMPLE_OPTIONS,
  sampleUrl,
  storageScopeOf,
} from "./samples";

const ROOT_KEYS = ["name", "dependencies", "devDependencies"];

const property = (value: unknown, key: string): unknown => Reflect.get(Object(value), key);

describe("サンプル", () => {
  it("Node のサンプルの ID は、sample-ids.ts の一覧と順まで一致する", () => {
    const ids = SAMPLES.filter((sample) => sample.project.tool === "node").map(({ id }) => id);
    expect(ids).toStrictEqual([...NODE_SAMPLE_IDS]);
  });

  it.each([nodeHttpSample, reactViteSample, reactHonoSample, honoSample])(
    "$name の package-lock.json は、package.json と同じ名前と依存を持つ",
    ({ project }) => {
      const manifest: unknown = JSON.parse(project.files["package.json"] ?? "");
      const lock: unknown = JSON.parse(project.files["package-lock.json"] ?? "");
      const root = property(property(lock, "packages"), "");
      expect(ROOT_KEYS.map((key) => property(root, key))).toStrictEqual(
        ROOT_KEYS.map((key) => property(manifest, key)),
      );
    },
  );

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

describe("SAMPLE_OPTIONS", () => {
  it("一覧のページと同じ順に、ID、表示の名前、開くページの URL を並べる", () => {
    expect(SAMPLE_OPTIONS).toStrictEqual([
      { id: "react-vite", name: "React（Vite）", url: "/code/?runtimes=node&sample=react-vite" },
      { id: "react-hono", name: "React と Hono", url: "/code/?runtimes=node&sample=react-hono" },
      { id: "hono", name: "Hono", url: "/code/?runtimes=node&sample=hono" },
      {
        id: "node-http",
        name: "Node の HTTP サーバー",
        url: "/code/?runtimes=node&sample=node-http",
      },
      { id: "postgresql", name: "PostgreSQL", url: "/code/?runtimes=sql&sample=postgresql" },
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
