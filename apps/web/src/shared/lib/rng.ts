// constraint: mulberry32 の定数で、変えると同じ種から別の列が出る(出典: https://github.com/bryc/code/blob/master/jshash/PRNGs.md#mulberry32)
const INCREMENT = 0x6d2b79f5;
const FIRST_SHIFT = 15;
const SECOND_SHIFT = 7;
const SECOND_MULTIPLIER = 61;
const LAST_SHIFT = 14;
const UINT32_RANGE = 4_294_967_296;

/** 呼ぶたびに、0 以上 1 未満の次の値を返す乱数。 */
export type Rng = () => number;

/** 種から、0 以上 1 未満の値を決まった順に返す乱数（mulberry32）を作る。 */
export function rng(seed: number): Rng {
  let s = seed;
  return () => {
    s = (s + INCREMENT) | 0;
    let t = Math.imul(s ^ (s >>> FIRST_SHIFT), 1 | s);
    t = (t + Math.imul(t ^ (t >>> SECOND_SHIFT), SECOND_MULTIPLIER | t)) ^ t;
    return ((t ^ (t >>> LAST_SHIFT)) >>> 0) / UINT32_RANGE;
  };
}
