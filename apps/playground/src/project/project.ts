import {
  type PlaygroundProject,
  type PlaygroundTool,
  isEmbedId,
  isSafeFilePath,
  playgroundProjectSchema,
} from "@fukuemon/playground-project";

export type { PlaygroundTool };
export { isSafeFilePath };

/**
 * プロジェクトの JSON と一覧を置く fukuemon.dev の origin。
 * 開発サーバーでだけ、環境変数 `VITE_SITE_ORIGIN` で替えられる。本番のビルドで読むと、手元の値が配信に入りうる
 */
export const SITE_ORIGIN: string =
  (import.meta.env.DEV ? import.meta.env.VITE_SITE_ORIGIN : undefined) || "https://fukuemon.dev";

/** 開いたプロジェクトと、保存のキーに使う埋め込みの ID。デフォルトのプロジェクトは、埋め込みの ID を持たない。 */
type OpenedProject<T extends PlaygroundTool> = {
  project: Extract<PlaygroundProject, { tool: T }>;
  embedId?: string;
};

/** プロジェクトを開けなかったときは、どの理由でも、エラーと一覧へのリンクを出す。 */
export type ProjectLoad<T extends PlaygroundTool> =
  | ({ kind: "opened" } & OpenedProject<T>)
  | { kind: "failed"; embedId: string };

/** 形に合う埋め込みの ID か。合わない ID は、取得せず、画面にも出さない。 */
export { isEmbedId };

export const projectUrl = (embedId: string) => `${SITE_ORIGIN}/playground-projects/${embedId}.json`;

/** 埋め込みの ID のプロジェクトの JSON を取得し、schema を確かめる。ツールの種類は問わない。画面が、runtimes と合わせて開けるかを決める。 */
export async function fetchProject(
  embedId: string,
  fetchJson: typeof fetch = fetch,
): Promise<ProjectLoad<PlaygroundTool>> {
  const failed = { kind: "failed", embedId } as const;
  if (!isEmbedId(embedId)) return failed;
  try {
    const response = await fetchJson(projectUrl(embedId));
    if (!response.ok) return failed;
    const parsed = playgroundProjectSchema.safeParse(await response.json());
    if (!parsed.success) return failed;
    return { kind: "opened", project: parsed.data, embedId };
  } catch {
    return failed;
  }
}

/**
 * ページの URL のクエリの `project` から、開くプロジェクトを決める。`project` が無いときは、defaultProject が返すデフォルトのプロジェクトを開く。
 * React の use に渡すので、同じ埋め込みの ID と同じデフォルトのプロジェクトには、同じ Promise を返す。
 */
export function createProjectLoader(
  defaultProject: (search: string) => PlaygroundProject,
  fetchJson: typeof fetch = fetch,
) {
  const loads = new Map<string | PlaygroundProject, Promise<ProjectLoad<PlaygroundTool>>>();
  const keyOf = (search: string) => {
    const embedId = new URLSearchParams(search).get("project");
    if (embedId !== null) return { key: embedId, load: () => fetchProject(embedId, fetchJson) };
    const project = defaultProject(search);
    return {
      key: project,
      load: () => Promise.resolve<ProjectLoad<PlaygroundTool>>({ kind: "opened", project }),
    };
  };
  return (search: string): Promise<ProjectLoad<PlaygroundTool>> => {
    const { key, load } = keyOf(search);
    const loaded = loads.get(key) ?? load();
    loads.set(key, loaded);
    return loaded;
  };
}
