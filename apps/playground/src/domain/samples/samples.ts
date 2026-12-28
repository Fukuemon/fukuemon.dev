import { type PlaygroundProject, isEmbedId } from "@fukuemon/playground-project";

import { nodeDefaultProject, sqlDefaultProject } from "../project/defaults";
import { honoProject } from "./hono";
import { reactHonoProject } from "./react-hono";
import { reactViteProject } from "./react-vite";
import type { NodeSampleId } from "./sample-ids";

/**
 * `project` を付けずに開くプロジェクト。ページのクエリの `sample` で選ぶ。
 * storageScope は保存のキーの後ろの部分で、無いものは、サンプルを足す前と同じ固定のキーに保存する。
 */
export type Sample = {
  name: string;
  storageScope?: string;
} & (
  | { id: NodeSampleId; project: Extract<PlaygroundProject, { tool: "node" }> }
  | { id: string; project: Exclude<PlaygroundProject, { tool: "node" }> }
);

/** React（Vite）のサンプル。storageScope を持ち、ほかのサンプルと保存先を分ける。 */
export const reactViteSample: Sample = {
  id: "react-vite",
  name: "React（Vite）",
  project: reactViteProject,
  // constraint: 埋め込みの ID の形（`a/b`）と重ならない値にする。記事のプロジェクトの保存と同じキーにならないためである
  storageScope: "sample:react-vite",
};

/** React の画面と Hono の API を同じ開発サーバーで動かすサンプル。 */
export const reactHonoSample: Sample = {
  id: "react-hono",
  name: "React と Hono",
  project: reactHonoProject,
  storageScope: "sample:react-hono",
};

/** Hono の API サーバーのサンプル。storageScope を持ち、ほかのサンプルと保存先を分ける。 */
export const honoSample: Sample = {
  id: "hono",
  name: "Hono",
  project: honoProject,
  storageScope: "sample:hono",
};

/** Node の HTTP サーバーのサンプル。storageScope を持たず、サンプルを足す前と同じ固定のキーに保存する。 */
export const nodeHttpSample: Sample = {
  id: "node-http",
  name: "Node の HTTP サーバー",
  project: nodeDefaultProject,
};

/** SQL だけを動かすサンプル。storageScope を持たない。 */
export const postgresqlSample: Sample = {
  id: "postgresql",
  name: "PostgreSQL",
  project: sqlDefaultProject,
};

const NODE_SAMPLES: Readonly<Record<NodeSampleId, Sample>> = {
  "react-vite": reactViteSample,
  "react-hono": reactHonoSample,
  hono: honoSample,
  "node-http": nodeHttpSample,
};

/** 一覧のページと同じ順のサンプル。 */
export const SAMPLES: readonly Sample[] = [...Object.values(NODE_SAMPLES), postgresqlSample];

/** サンプルを開くページの URL。`runtimes` は、サンプルのプロジェクトの `tool` にする。 */
export const sampleUrl = (sample: Sample): string =>
  `/code/?runtimes=${sample.project.tool}&sample=${sample.id}`;

/** サンプルを切り替えるメニューに並べる、一覧のページと同じ順のサンプルの ID、表示の名前、開くページの URL。 */
export const SAMPLE_OPTIONS = SAMPLES.map((sample) => ({
  id: sample.id,
  name: sample.name,
  url: sampleUrl(sample),
}));

/** `sample` の値のサンプル。知らない値では undefined を返す。 */
export const findSample = (id: string): Sample | undefined =>
  SAMPLES.find((sample) => sample.id === id);

/**
 * ページの URL のクエリから、保存のキーの後ろの部分を決める。`project` があれば埋め込みの ID に、無ければ `sample` のサンプルのものにする。
 * 形に合わない埋め込みの ID と知らない `sample` では、プロジェクトを開けないので undefined を返す。
 */
export function storageScopeOf(search: string): { scope: string | undefined } | undefined {
  const params = new URLSearchParams(search);
  const embedId = params.get("project");
  if (embedId !== null) return isEmbedId(embedId) ? { scope: embedId } : undefined;
  const id = params.get("sample");
  if (id === null) return { scope: undefined };
  const sample = findSample(id);
  return sample && { scope: sample.storageScope };
}
