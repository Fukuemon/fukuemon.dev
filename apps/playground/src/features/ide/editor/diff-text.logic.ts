import type { DiffReport } from "../../../shared/code-editor/line-diff-extension";
import type { DiffRow } from "../../../shared/lib/line-diff.logic";

const KINDS: Record<DiffRow["kind"], string> = {
  add: "追加した行",
  change: "変更した行",
  remove: "削除した行",
};

/**
 * 差分の 1 行の読み上げの文。
 *
 * @param row - 差分の 1 行
 * @returns 種類、行番号、中身の文。消えた行は、行番号を持たない。「変更」の行と組の消えた行は「変更前の行」にする
 */
export function rowSentence(row: DiffRow): string {
  const { kind, line, text } = row;
  const name = row.kind === "remove" && row.paired ? "変更前の行" : KINDS[kind];
  return `${name}${line === undefined ? "" : `、${line} 行目`}: ${text}`;
}

/**
 * 差分の行数の文。
 *
 * @param report - 今のファイルの差分
 * @returns 元のコードに無いファイルは undefined。比べる相手が無いので、行数を数えない
 */
export function countSentence({ isNew, counts }: DiffReport): string | undefined {
  if (isNew) return undefined;
  return `追加 ${counts.add} 行、変更 ${counts.change} 行、削除 ${counts.removed} 行`;
}
