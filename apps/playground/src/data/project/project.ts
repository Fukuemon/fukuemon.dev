import {
  type PlaygroundProject,
  type PlaygroundTool,
  isEmbedId,
  isSafeFilePath,
  playgroundProjectSchema,
} from "@fukuemon/playground-project";

import { type Sample, findSample } from "../samples/samples";

export type { PlaygroundTool };
export { isSafeFilePath };

/**
 * プロジェクトの JSON と一覧を置く fukuemon.dev の origin。
 * 開発サーバーでだけ、環境変数 `VITE_SITE_ORIGIN` で替えられる。本番のビルドで読むと、手元の値が配信に入りうる
 */
export const SITE_ORIGIN: string =
  (import.meta.env.DEV ? import.meta.env.VITE_SITE_ORIGIN : undefined) || "https://fukuemon.dev";

/** 開いたプロジェクトと、記事のプロジェクトの埋め込みの ID か、`project` を付けずに開いたサンプルのどちらか。 */
type OpenedProject<T extends PlaygroundTool> = {
  project: Extract<PlaygroundProject, { tool: T }>;
  embedId?: string;
  sample?: Sample;
};

/**
 * プロジェクトを開けなかった結果。読み直しても直らない失敗（404、ID の形の誤り、JSON でない本文、schema の誤り）は not-found に、
 * 時間を置けば直りうる失敗（本文を読む途中も含む通信の例外と、404 以外の失敗の応答）は unavailable にする。
 */
export type LoadFailed = { kind: "failed"; embedId: string; reason: "not-found" | "unavailable" };

export type ProjectLoad<T extends PlaygroundTool> =
  | ({ kind: "opened" } & OpenedProject<T>)
  | LoadFailed;

/** 形に合う埋め込みの ID か。合わない ID は、取得せず、画面にも出さない。 */
export { isEmbedId };

export const projectUrl = (embedId: string) => `${SITE_ORIGIN}/playground-projects/${embedId}.json`;

/** 埋め込みの ID のプロジェクトの JSON を取得し、schema を確かめる。ツールの種類は問わない。画面が、runtimes と合わせて開けるかを決める。 */
export async function fetchProject(
  embedId: string,
  fetchJson: typeof fetch = fetch,
): Promise<ProjectLoad<PlaygroundTool>> {
  const notFound = { kind: "failed", embedId, reason: "not-found" } as const;
  const unavailable = { kind: "failed", embedId, reason: "unavailable" } as const;
  if (!isEmbedId(embedId)) return notFound;
  let response: Response;
  try {
    response = await fetchJson(projectUrl(embedId));
  } catch {
    return unavailable;
  }
  if (response.status === 404) return notFound;
  if (!response.ok) return unavailable;
  let json: unknown;
  try {
    json = await response.json();
  } catch (error) {
    // constraint: 本文が JSON でないときは SyntaxError になる。本文を読む途中で通信が切れたときは、ほかの例外になる
    return error instanceof SyntaxError ? notFound : unavailable;
  }
  const parsed = playgroundProjectSchema.safeParse(json);
  if (!parsed.success) return notFound;
  return { kind: "opened", project: parsed.data, embedId };
}

const UNKNOWN_SAMPLE = Symbol("unknown-sample");

/**
 * ページの URL のクエリから、開くプロジェクトを決める。`project` があれば記事のプロジェクトを、無ければ `sample` のサンプルを開く。
 * `sample` も無いときは defaultSample が返すサンプルを開き、知らない `sample` では not-found を返して値を画面に出さない。
 * React の use に渡すので、同じ埋め込みの ID と同じサンプルには、同じ Promise を返す。
 */
export function createProjectLoader(
  defaultSample: (search: string) => Sample,
  fetchJson: typeof fetch = fetch,
) {
  const loads = new Map<string | Sample | symbol, Promise<ProjectLoad<PlaygroundTool>>>();
  const keyOf = (search: string) => {
    const params = new URLSearchParams(search);
    const embedId = params.get("project");
    if (embedId !== null) return { key: embedId, load: () => fetchProject(embedId, fetchJson) };
    const id = params.get("sample");
    const sample = id === null ? defaultSample(search) : findSample(id);
    if (sample === undefined) {
      return {
        key: UNKNOWN_SAMPLE,
        load: () =>
          Promise.resolve<ProjectLoad<PlaygroundTool>>({
            kind: "failed",
            embedId: "",
            reason: "not-found",
          }),
      };
    }
    return {
      key: sample,
      load: () =>
        Promise.resolve<ProjectLoad<PlaygroundTool>>({
          kind: "opened",
          project: sample.project,
          sample,
        }),
    };
  };
  return (search: string): Promise<ProjectLoad<PlaygroundTool>> => {
    const { key, load } = keyOf(search);
    const loaded = loads.get(key) ?? load();
    loads.set(key, loaded);
    return loaded;
  };
}
