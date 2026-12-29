/** 今のコードの行に付く印。 */
export type LineMark = "add" | "change";

/** 元のコードから消えた行。 */
type RemovedLine = {
  /** 元のコードでの行番号（1 始まり）。 */
  baseLine: number;
  /** この行は、今のコードの何行目の前にあったか（1 始まり）。末尾より後ろなら、行数より 1 大きい。 */
  before: number;
  text: string;
  /** 似た行が足されていて、そちらに「変更」の印が付いている。 */
  paired: boolean;
};

/** 1 つのファイルの、元のコードと今のコードの行の差分。 */
export type LineDiff = {
  /** 元のコードに無いファイル。全部の行が「追加」になる。 */
  isNew: boolean;
  /** 今のコードの行番号（1 始まり）ごとの印。印の無い行は入れない。 */
  marks: ReadonlyMap<number, LineMark>;
  /** 消えた行。元のコードの順に並ぶ。 */
  removed: readonly RemovedLine[];
  /** 行数。removed は、paired でない行だけを数える。 */
  counts: { add: number; change: number; removed: number };
};

/** 消えた行と足した行を「変更」とみなす、2 文字の組の一致の割合の下限。この値は含まない。 */
const SIMILARITY = 0.5;
/** 似ているかを比べる、文字の組の長さ。 */
const GRAM = 2;

// constraint: 空の文字列は 0 行にする。1 行の空行にすると、空のファイルに書き足したときに削除の印が出る
// constraint: 改行は CodeMirror と同じく CR LF と CR も区切りにする。LF だけで分けると、CR LF の教材はエディタで全部の行が変更になる
const split = (text: string): string[] => (text === "" ? [] : text.split(/\r\n|\r|\n/));

/**
 * 2 つのファイルの行の並びが同じかを返す。行の区切りの違いだけのファイルは同じとみなす。差分の表は作らない。
 *
 * @param base - 元のコード
 * @param current - 今のコード
 * @returns diffLines の marks と removed が空になるときは true
 */
export function sameLines(base: string, current: string): boolean {
  const a = split(base);
  const b = split(current);
  return a.length === b.length && a.every((line, i) => line === b[i]);
}

/**
 * 元のコードと今のコードを、最長共通部分列で行ごとに比べる。
 *
 * @param base - 元のコード。元のコードに無いファイルは undefined を渡す
 * @param current - 今のコード
 * @returns 追加と変更の行の印、消えた行、行数。差分が無いときは、marks と removed が空になる
 */
export function diffLines(base: string | undefined, current: string): LineDiff {
  const a = base === undefined ? [] : split(base);
  const b = split(current);
  const marks = new Map<number, LineMark>();
  const removed: RemovedLine[] = [];
  let change = 0;

  // constraint: 両端の同じ行は表に入れない。入力のたびに呼ぶので、書き換えた範囲の大きさで時間が決まるようにする
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail++;
  }
  const rows = a.length - head - tail;
  const columns = b.length - head - tail;
  const width = columns + 1;
  const common = new Uint32Array((rows + 1) * width);
  const at = (i: number, j: number): number => common[i * width + j] ?? 0;
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      common[i * width + j] =
        a[head + i] === b[head + j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }

  let gone: { index: number; before: number }[] = [];
  let added: number[] = [];
  const flush = (): void => {
    const candidates = added.map((index) => ({ index, pairs: bigrams(b[index] ?? "") }));
    // constraint: まとまりの消えた行は、全部を先頭の位置に置く。足した行の後ろに入ると、並べたときに新旧が交ざる
    const before = gone[0]?.before ?? 0;
    for (const { index } of gone) {
      const text = a[index] ?? "";
      const pairs = bigrams(text);
      let best = -1;
      let score = SIMILARITY;
      if (text.trim() !== "") {
        for (const [position, candidate] of candidates.entries()) {
          const value = similarity(pairs, candidate.pairs);
          if (value > score) [best, score] = [position, value];
        }
      }
      const [match] = best < 0 ? [] : candidates.splice(best, 1);
      if (match) {
        marks.set(match.index + 1, "change");
        change++;
      }
      removed.push({ baseLine: index + 1, before, text, paired: match !== undefined });
    }
    for (const { index } of candidates) marks.set(index + 1, "add");
    gone = [];
    added = [];
  };

  let i = 0;
  let j = 0;
  while (i < rows || j < columns) {
    if (i < rows && j < columns && a[head + i] === b[head + j]) {
      flush();
      i++;
      j++;
    } else if (i < rows && (j >= columns || at(i + 1, j) >= at(i, j + 1))) {
      gone.push({ index: head + i, before: head + j + 1 });
      i++;
    } else {
      added.push(head + j);
      j++;
    }
  }
  flush();

  return {
    isNew: base === undefined,
    marks,
    removed,
    counts: {
      add: marks.size - change,
      change,
      removed: removed.filter((line) => !line.paired).length,
    },
  };
}

/** 差分の 1 行。消えた行は、今のコードに行が無いので line を持たない。 */
export type DiffRow =
  | { kind: LineMark; line: number; text: string }
  | { kind: "remove"; line?: undefined; text: string; paired: boolean };

/**
 * 印の付いた行と消えた行を、上から並べる順にする。
 *
 * @param diff - diffLines の結果
 * @param current - diffLines に渡した今のコード
 * @returns 消えた行を、続く今の行の前に置いた並び
 */
export function diffRows(diff: LineDiff, current: string): DiffRow[] {
  const lines = split(current);
  const rows: DiffRow[] = [];
  let next = 0;
  for (let line = 1; line <= lines.length + 1; line++) {
    for (; diff.removed[next]?.before === line; next++) {
      const { text = "", paired = false } = diff.removed[next] ?? {};
      rows.push({ kind: "remove", text, paired });
    }
    const kind = diff.marks.get(line);
    if (kind) rows.push({ kind, line, text: lines[line - 1] ?? "" });
  }
  return rows;
}

function bigrams(line: string): ReadonlySet<string> {
  const text = line.trim();
  return new Set(
    Array.from({ length: Math.max(0, text.length - GRAM + 1) }, (_, i) => text.slice(i, i + GRAM)),
  );
}

function similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let shared = 0;
  for (const pair of a) if (b.has(pair)) shared++;
  // constraint: 2 つの集合の一致の割合は Dice の係数で出す。共通の組を両方の側で数えるので、2 倍にする
  return (shared + shared) / (a.size + b.size || 1);
}
