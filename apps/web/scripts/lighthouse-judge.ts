const HALF_DIVISOR = 2;

/** Lighthouse の計測（scripts/measure-top-lighthouse.mjs。既定はトップで、--path でほかのページ）の 1 回の値のうち、集計に使うもの */
export type Row = {
  score: number;
  fcp: number;
  lcp: number;
  tbt: number;
  si: number;
  cls: number;
};

const KEYS = ["score", "fcp", "lcp", "tbt", "si", "cls"] as const;
type Medians = Record<(typeof KEYS)[number], number>;
type Judged = { median: Medians | null };

/** 計測の引数のうち、apps/web/adr/top-lighthouse-measurement.md の合否の条件に関わるもの */
export type Conditions = { visit: string; gpu: string; throttling: string; runs: number };

/** apps/web/adr/top-lighthouse-measurement.md で合否に使う回数 */
const JUDGED_RUNS = 5;

/**
 * apps/web/adr/top-lighthouse-measurement.md の合否の条件で測ったか。条件は Metal、simulate、5 回で、
 * 庭を出すトップは 2 回目以降の訪問（second）、庭を出さないトップは reduced-motion で測る
 */
export function isAdrConditions(c: Conditions): boolean {
  return (
    (c.visit === "second" || c.visit === "reduced-motion") &&
    c.gpu === "metal" &&
    c.throttling === "simulate" &&
    c.runs === JUDGED_RUNS
  );
}

/** 指標ごとの中央値。偶数の回は中央の 2 つの値の平均にする。回が無いときは null */
export function medians(rows: readonly Row[]): Medians | null {
  if (rows.length === 0) return null;
  const median = (k: (typeof KEYS)[number]): number => {
    const v = rows.map((r) => r[k]).sort((x, y) => x - y);
    const low = v[Math.floor((v.length - 1) / HALF_DIVISOR)] ?? Number.NaN;
    const high = v[Math.floor(v.length / HALF_DIVISOR)] ?? Number.NaN;
    return (low + high) / HALF_DIVISOR;
  };
  return {
    score: median("score"),
    fcp: median("fcp"),
    lcp: median("lcp"),
    tbt: median("tbt"),
    si: median("si"),
    cls: median("cls"),
  };
}

/** 合否の判定に使う中央値（apps/web/adr/top-lighthouse-measurement.md）。全ての回を使う */
export function judge(rows: readonly Row[]): Judged {
  return { median: medians(rows) };
}
