import type { PlaygroundProject } from "@fukuemon/playground-project";

/** search params の `runtimes` に書ける実行環境（apps/playground/adr/code-screen-and-runtimes.md）。 */
const RUNTIMES = ["node", "go", "sql", "shell"] as const;
type Runtime = (typeof RUNTIMES)[number];

/** `runtimes` で選んだ実行環境。first は、最初に前に出すペインを決める先頭の値である。 */
export type RuntimeSelection = { selected: ReadonlySet<Runtime>; first: Runtime | undefined };

const isRuntime = (value: string): value is Runtime =>
  (RUNTIMES as readonly string[]).includes(value);

/**
 * search params の `runtimes` を読む。知らない値は無視し、有効な値が 1 つも無いときと `runtimes` が無いときは、4 つ全てを選んだことにする。
 * `shell` だけのときは、シェルのペイン（#351）がまだ無いので、`node` と `sql` を選んだことにする。
 */
export function parseRuntimes(search: string): RuntimeSelection {
  const raw = new URLSearchParams(search).get("runtimes");
  const values = (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(isRuntime);
  if (values.length === 0) return { selected: new Set(RUNTIMES), first: undefined };
  const selected = new Set(values);
  if (selected.size === 1 && selected.has("shell")) {
    return { selected: new Set(["node", "sql", "shell"]), first: "shell" };
  }
  return { selected, first: values[0] };
}

/** Node の実行環境を起動するか。`go` を選んだときも、Go のサーバーのプレビューのために起動する。 */
export const usesNode = ({ selected }: RuntimeSelection) =>
  selected.has("node") || selected.has("go");

/** 画面に出すペインの組。node はファイル、エディタ、プレビュー、ログ、コンソール、ネットワークを、sql は SQL のパネルを出す。 */
export type Panes = { node: boolean; sql: boolean };

/**
 * `runtimes` で選んだものと、プロジェクトが動かせるものの重なり。
 * Node のペインは node のプロジェクトで、SQL のパネルは sql のプロジェクトか DB を使う node のプロジェクトで出せる。
 * Go のペイン（#350）とシェルのペイン（#351）はまだ無いので、go のプロジェクトはどのペインも出せない。
 */
export function panesFor(selection: RuntimeSelection, project: PlaygroundProject): Panes {
  const node = usesNode(selection) && project.tool === "node";
  const sqlCapable =
    project.tool === "sql" || (project.tool === "node" && project.database === true);
  return { node, sql: selection.selected.has("sql") && sqlCapable };
}
