import { type PlaygroundProject, playgroundProjectSchema } from "@fukuemon/playground-project";
import { describe, expect, it, vi } from "vitest";

import {
  goDefaultProject,
  nodeDefaultProject,
  sqlDefaultProject,
} from "../../domain/project/defaults";
import { createProjectLoader, fetchProject, isEmbedId, projectUrl } from "./project";
import { nodeHttpSample, reactViteSample, postgresqlSample } from "../../domain/samples/samples";

const sqlProject = {
  tool: "sql",
  version: "v1",
  files: { "query.sql": "select 1;" },
  open: "query.sql",
} satisfies PlaygroundProject;

const respond = (body: unknown, init: ResponseInit = {}) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), init));

describe("デフォルトのプロジェクト", () => {
  it.each([
    ["SQL", sqlDefaultProject],
    ["Node", nodeDefaultProject],
    ["Go", goDefaultProject],
  ])("%s のツールのものは、プロジェクトの schema に合う", (_, project) => {
    expect(playgroundProjectSchema.safeParse(project).success).toBe(true);
  });
});

describe("projectUrl", () => {
  it("埋め込みの ID から、fukuemon.dev の JSON の URL を作る", () => {
    expect(projectUrl("btree-index/explain")).toBe(
      "https://fukuemon.dev/playground-projects/btree-index/explain.json",
    );
  });
});

describe("isEmbedId", () => {
  it.each([
    ["btree-index/explain", true],
    ["../secret", false],
    ["a/b/c", false],
    ["A/b", false],
  ])("%s は %s", (value, expected) => {
    expect(isEmbedId(value)).toBe(expected);
  });
});

describe("fetchProject", () => {
  it("schema に合うプロジェクトを、ツールを問わずに開く", async () => {
    expect(await fetchProject("a/b", respond(sqlProject))).toStrictEqual({
      kind: "opened",
      project: sqlProject,
      embedId: "a/b",
    });
  });

  it("埋め込みの ID の JSON の URL を取得する", async () => {
    const fetchJson = respond(sqlProject);
    await fetchProject("a/b", fetchJson);
    expect(fetchJson.mock.calls).toStrictEqual([
      ["https://fukuemon.dev/playground-projects/a/b.json"],
    ]);
  });

  it.each([
    ["形の誤った埋め込みの ID", "../secret", respond(sqlProject)],
    ["空の埋め込みの ID", "", respond(sqlProject)],
    ["404", "a/b", respond({}, { status: 404 })],
    ["schema に合わない JSON", "a/b", respond({ tool: "sql" })],
    [
      "作業ディレクトリの外を指す files のキー",
      "a/b",
      respond({ ...sqlProject, files: { ...sqlProject.files, "../a.sql": "" } }),
    ],
    ["JSON でない本文", "a/b", vi.fn<typeof fetch>(async () => new Response("<html>"))],
  ])("%s は、見つからないことにする", async (_, embedId, fetchJson) => {
    expect(await fetchProject(embedId, fetchJson)).toStrictEqual({
      kind: "failed",
      embedId,
      reason: "not-found",
    });
  });

  it.each([
    ["取得の失敗", vi.fn<typeof fetch>(async () => Promise.reject(new TypeError("offline")))],
    ["500", respond({}, { status: 500 })],
    ["503", respond({}, { status: 503 })],
    ["403", respond({}, { status: 403 })],
    ["429", respond({}, { status: 429 })],
    [
      "本文を読む途中の通信の失敗",
      vi.fn<typeof fetch>(async () => {
        const response = new Response("{}");
        vi.spyOn(response, "json").mockRejectedValue(new TypeError("network"));
        return response;
      }),
    ],
  ])("%s は、読み込めなかったことにする", async (_, fetchJson) => {
    expect(await fetchProject("a/b", fetchJson)).toStrictEqual({
      kind: "failed",
      embedId: "a/b",
      reason: "unavailable",
    });
  });

  it("形の誤った埋め込みの ID では、取得しない", async () => {
    const fetchJson = respond(sqlProject);
    await fetchProject("a/b?x=1", fetchJson);
    expect(fetchJson).not.toHaveBeenCalled();
  });
});

describe("createProjectLoader", () => {
  const defaultProject = postgresqlSample;

  it("project も sample も無いときは、既定のサンプルを開く", async () => {
    const load = createProjectLoader(() => defaultProject, respond(sqlProject));
    expect(await load("")).toStrictEqual({
      kind: "opened",
      project: postgresqlSample.project,
      sample: postgresqlSample,
    });
  });

  it("sample があるときは、そのサンプルを開く", async () => {
    const load = createProjectLoader(() => defaultProject, respond(sqlProject));
    expect(await load("?runtimes=node&sample=react-vite")).toStrictEqual({
      kind: "opened",
      project: reactViteSample.project,
      sample: reactViteSample,
    });
  });

  it("知らない sample では、既定のサンプルを開かず、値を出さない not-found を返す", async () => {
    const load = createProjectLoader(() => defaultProject, respond(sqlProject));
    expect(await load("?sample=unknown")).toStrictEqual({
      kind: "failed",
      embedId: "",
      reason: "not-found",
    });
  });

  it("sample と project の両方があるときは、project のプロジェクトを開く", async () => {
    const load = createProjectLoader(() => defaultProject, respond(sqlProject));
    expect(await load("?sample=react-vite&project=a/b")).toStrictEqual({
      kind: "opened",
      project: sqlProject,
      embedId: "a/b",
    });
  });

  it("project が空のときは、デフォルトのプロジェクトを開かない", async () => {
    const load = createProjectLoader(() => defaultProject, respond(sqlProject));
    expect(await load("?project=")).toStrictEqual({
      kind: "failed",
      embedId: "",
      reason: "not-found",
    });
  });

  it("project も sample も無いときは、search から既定のサンプルを選ぶ", async () => {
    const load = createProjectLoader(
      (search) => (search.includes("runtimes=sql") ? postgresqlSample : nodeHttpSample),
      respond(sqlProject),
    );
    const projects = [await load("?runtimes=sql"), await load("?runtimes=node")].map(
      (loaded) => loaded.kind === "opened" && loaded.project,
    );
    expect(projects).toStrictEqual([sqlDefaultProject, nodeDefaultProject]);
  });

  it("同じサンプルには、同じ Promise を返す", () => {
    const load = createProjectLoader(() => defaultProject, respond(sqlProject));
    expect(load("")).toBe(load("?runtimes=sql"));
  });

  it("同じ埋め込みの ID には、同じ Promise を返す", () => {
    const load = createProjectLoader(() => defaultProject, respond(sqlProject));
    expect(load("?project=a/b")).toBe(load("?project=a/b"));
  });

  it("同じ埋め込みの ID は、1 回だけ取得する", () => {
    const fetchJson = respond(sqlProject);
    const load = createProjectLoader(() => defaultProject, fetchJson);
    void load("?project=a/b");
    void load("?project=a/b");
    expect(fetchJson).toHaveBeenCalledTimes(1);
  });
});
