const MAX_SERIES_PATH_SEGMENTS = 2;

/** シリーズのディレクトリの下に、さらにサブディレクトリがあるときに `planSeries` が投げるエラー。 */
export class NestedSeriesError extends Error {
  readonly path: string;

  constructor(path: string) {
    super(`シリーズのディレクトリの下に、さらにディレクトリがあります: ${path}`);
    this.name = "NestedSeriesError";
    this.path = path;
  }
}

/** シリーズのディレクトリに `index.md` が無いときに `planSeries` が投げるエラー。 */
export class MissingSeriesIndexError extends Error {
  readonly series: string;
  readonly paths: readonly string[];

  constructor(series: string, paths: readonly string[]) {
    super(
      `シリーズ ${series} に index.md がありません。タイトルと説明を書いてください: ${paths.join(", ")}`,
    );
    this.name = "MissingSeriesIndexError";
    this.series = series;
    this.paths = paths;
  }
}

/** シリーズに入れない単体の記事に `order` が書かれているときに `planSeries` が投げるエラー。 */
export class StandaloneOrderError extends Error {
  readonly path: string;

  constructor(path: string) {
    super(`シリーズに入れない記事に order を書いています。消してください: ${path}`);
    this.name = "StandaloneOrderError";
    this.path = path;
  }
}

/** シリーズの中の記事に `order` が無いときに `planSeries` が投げるエラー。 */
export class MissingOrderError extends Error {
  readonly path: string;

  constructor(path: string) {
    super(`シリーズの中の記事に order がありません: ${path}`);
    this.name = "MissingOrderError";
    this.path = path;
  }
}

/** 同じシリーズの中で複数の記事が同じ `order` を持つときに `planSeries` が投げるエラー。 */
export class DuplicateOrderError extends Error {
  readonly series: string;
  readonly order: number;
  readonly paths: readonly string[];

  constructor(series: string, order: number, paths: readonly string[]) {
    super(`シリーズ ${series} で order ${order} が重複しています: ${paths.join(", ")}`);
    this.name = "DuplicateOrderError";
    this.series = series;
    this.order = order;
    this.paths = paths;
  }
}

/** path は `articles/` からの相対パス (`rdbms/intro.md`、`standalone.md`) */
export type ArticleEntry = { path: string; order?: number | undefined };

/** 1 つのシリーズのディレクトリ名と、読む順に並べた記事のパス一覧。 */
export type SeriesPlan = {
  name: string;
  /** order の昇順に並べた記事の path */
  articlePaths: string[];
};

/**
 * シリーズのディレクトリの構造と order を検査し、読む順を決める。
 * シリーズに入れない記事は計画に現れない。
 * seriesIndexNames は index.md を持つシリーズのディレクトリ名。
 *
 * @param entries - 検査する記事の相対パスと `order` の一覧
 * @param seriesIndexNames - `index.md` を持つシリーズのディレクトリ名の集合
 * @returns シリーズごとの読む順の計画
 * @throws {NestedSeriesError} シリーズのディレクトリの下にさらに階層があるとき
 * @throws {StandaloneOrderError} シリーズ外の単体記事に `order` があるとき
 * @throws {MissingSeriesIndexError} シリーズのディレクトリに `index.md` が無いとき
 * @throws {MissingOrderError} シリーズ内の記事に `order` が無いとき
 * @throws {DuplicateOrderError} 同じシリーズ内で `order` が重複しているとき
 * @example
 * planSeries(
 *   [{ path: "rdbms/second.md", order: 2 }, { path: "rdbms/first.md", order: 1 }],
 *   new Set(["rdbms"]),
 * );
 * // => [{ name: "rdbms", articlePaths: ["rdbms/first.md", "rdbms/second.md"] }]
 */
export function planSeries(
  entries: readonly ArticleEntry[],
  seriesIndexNames: ReadonlySet<string>,
): SeriesPlan[] {
  const bySeries = new Map<string, ArticleEntry[]>();

  for (const entry of entries) {
    const segments = entry.path.split("/");
    if (segments.length > MAX_SERIES_PATH_SEGMENTS) throw new NestedSeriesError(entry.path);
    const [first = ""] = segments;
    if (segments.length === 1) {
      if (entry.order !== undefined) throw new StandaloneOrderError(entry.path);
      continue;
    }
    const list = bySeries.get(first) ?? [];
    list.push(entry);
    bySeries.set(first, list);
  }

  const plans: SeriesPlan[] = [];
  for (const [name, members] of bySeries) {
    if (!seriesIndexNames.has(name)) {
      throw new MissingSeriesIndexError(
        name,
        members.map((m) => m.path),
      );
    }
    const byOrder = new Map<number, string[]>();
    for (const { path, order } of members) {
      if (order === undefined) throw new MissingOrderError(path);
      byOrder.set(order, [...(byOrder.get(order) ?? []), path]);
    }
    for (const [order, paths] of byOrder) {
      if (paths.length > 1) throw new DuplicateOrderError(name, order, paths);
    }
    plans.push({
      name,
      articlePaths: [...byOrder.entries()].sort(([a], [b]) => a - b).flatMap(([, paths]) => paths),
    });
  }
  return plans;
}
