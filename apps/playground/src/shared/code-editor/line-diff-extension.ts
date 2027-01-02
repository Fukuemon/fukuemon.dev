import {
  type EditorState,
  type Extension,
  Facet,
  type Range,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  type BlockInfo,
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  gutter,
} from "@codemirror/view";

import { type DiffRow, type LineDiff, diffLines, diffRows } from "../lib/line-diff.logic";
import { RemovedLines, Sign, alignRemovedSigns } from "./line-diff-parts";
import { WRAP_MEDIA } from "./wrap-query";

/** エディタの外へ知らせる差分。 */
export type DiffReport = {
  isNew: boolean;
  counts: LineDiff["counts"];
  rows: readonly DiffRow[];
};

/** 消えた行を並べて出すかを切り替える。 */
export const setShowRemoved = StateEffect.define<boolean>();

type Source = { base: string | undefined };

const source = Facet.define<Source, Source | undefined>({ combine: (values) => values[0] });

type DiffState = {
  ready: boolean;
  showRemoved: boolean;
  diff: LineDiff | undefined;
  decorations: DecorationSet;
};

const compute = (state: EditorState, ready: boolean): LineDiff | undefined => {
  const from = state.facet(source);
  return ready && from ? diffLines(from.base, state.doc.toString()) : undefined;
};

const diffField = StateField.define<DiffState>({
  create: (state) => {
    const ready = !state.readOnly;
    const diff = compute(state, ready);
    return { ready, showRemoved: false, diff, decorations: decorations(state, diff, false) };
  },
  update: (value, transaction) => {
    const { state, startState } = transaction;
    // constraint: 1 度でも入力を受け付けるまで比べない。ファイルを読む前の空の中身を比べると、全部の行が削除になる
    const ready = value.ready || !state.readOnly;
    const showRemoved = transaction.effects.reduce(
      (shown, effect) => (effect.is(setShowRemoved) ? effect.value : shown),
      value.showRemoved,
    );
    const stale =
      transaction.docChanged ||
      ready !== value.ready ||
      startState.facet(source) !== state.facet(source);
    if (!stale && showRemoved === value.showRemoved) return value;
    const diff = stale ? compute(state, ready) : value.diff;
    return { ready, showRemoved, diff, decorations: decorations(state, diff, showRemoved) };
  },
  // constraint: 行の間に置く部品は、表示の関数ではなく、状態から直接渡す。CodeMirror は行の高さを測る前に部品が要る
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

function decorations(
  state: EditorState,
  diff: LineDiff | undefined,
  showRemoved: boolean,
): DecorationSet {
  if (!diff) return Decoration.none;
  const ranges: Range<Decoration>[] = [];
  for (const [line, mark] of diff.marks) {
    if (line > state.doc.lines) continue;
    ranges.push(Decoration.line({ class: `cm-diffLine-${mark}` }).range(state.doc.line(line).from));
  }
  if (showRemoved) {
    const groups = new Map<number, string[]>();
    for (const { before, text } of diff.removed) {
      const lines = groups.get(before);
      if (lines) lines.push(text);
      else groups.set(before, [text]);
    }
    for (const [before, lines] of groups) {
      const past = before > state.doc.lines;
      ranges.push(
        Decoration.widget({
          widget: new RemovedLines(lines),
          block: true,
          side: past ? 1 : -1,
        }).range(past ? state.doc.length : state.doc.line(before).from),
      );
    }
  }
  return Decoration.set(ranges, true);
}

function lineSign(view: EditorView, block: BlockInfo): Sign | null {
  const { diff, showRemoved } = view.state.field(diffField);
  if (!diff) return null;
  const { number } = view.state.doc.lineAt(block.from);
  const mark = diff.marks.get(number);
  // constraint: 消えた行を並べていないときは、消えた位置の行に印を出す。末尾より後ろで消えた行は、最後の行に寄せる
  const removedHere =
    !showRemoved &&
    diff.removed.some(
      (line) => !line.paired && Math.min(line.before, view.state.doc.lines) === number,
    );
  if (mark) return new Sign(removedHere ? [mark, "remove"] : [mark]);
  return removedHere ? new Sign(["remove"]) : null;
}

const signGutter = gutter({
  class: "cm-diffGutter",
  lineMarker: lineSign,
  widgetMarker: (_view, widget) =>
    widget instanceof RemovedLines ? new Sign(["remove"], widget.lines.length) : null,
  lineMarkerChange: (update) =>
    update.startState.field(diffField) !== update.state.field(diffField),
  initialSpacer: () => new Sign(["change", "remove"]),
});

// constraint: 選択があるときは、行の面を消す。行の面は選択の層より上に描かれ、選択の範囲を隠すため（extensions.ts のアクティブ行と同じ）
const theme = EditorView.theme({
  // constraint: 左の 3px は印の線が使うので、字をその右に置く
  ".cm-diffGutter .cm-gutterElement": {
    padding: "0 2px 0 5px",
    textAlign: "center",
    fontWeight: "bold",
  },
  ".cm-diffSign-add": {
    color: "var(--app-color-diff-add)",
    backgroundColor: "var(--app-color-diff-add-surface)",
    boxShadow: "inset 3px 0 var(--app-color-diff-add)",
  },
  ".cm-diffSign-change": {
    color: "var(--app-color-diff-change)",
    backgroundColor: "var(--app-color-diff-change-surface)",
    boxShadow: "inset 3px 0 var(--app-color-diff-change)",
  },
  ".cm-diffSign-remove": {
    color: "var(--app-color-diff-remove)",
    backgroundColor: "var(--app-color-diff-remove-surface)",
    boxShadow: "inset 3px 0 var(--app-color-diff-remove)",
  },
  ".cm-diffSign .cm-diffSign-remove-text": { color: "var(--app-color-diff-remove)" },
  ".cm-line.cm-diffLine-add": { backgroundColor: "var(--app-color-diff-add-surface)" },
  ".cm-line.cm-diffLine-change": { backgroundColor: "var(--app-color-diff-change-surface)" },
  "&:has(.cm-selectionBackground) .cm-line:is(.cm-diffLine-add, .cm-diffLine-change)": {
    backgroundColor: "transparent",
  },
  ".cm-removedLine": {
    // constraint: .cm-line と同じ余白にし、今の行と字の位置をそろえる
    padding: "0 2px 0 6px",
    whiteSpace: "pre",
    color: "var(--app-color-diff-remove)",
    backgroundColor: "var(--app-color-diff-remove-surface)",
    textDecoration: "line-through",
  },
  [WRAP_MEDIA]: { ".cm-removedLine": { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } },
});

const reportOf = (state: EditorState): DiffReport | undefined => {
  const { diff } = state.field(diffField);
  return (
    diff && {
      isNew: diff.isNew,
      counts: diff.counts,
      rows: diffRows(diff, state.doc.toString()),
    }
  );
};

/**
 * 元のコードとの差分を、左端の印と行の面で示す拡張。
 * 消えた行は setShowRemoved で並べる。並べた行は編集できない。
 * 入力欄が 1 度も入力を受け付けていない間は、何も出さない。
 *
 * @param base - 元のコード。元のコードに無いファイルは undefined を渡す
 * @param onReport - 差分が決まったときと変わったときに呼ぶ
 */
export function lineDiffExtension(
  base: string | undefined,
  onReport: (report: DiffReport) => void,
): Extension {
  return [
    source.of({ base }),
    diffField,
    signGutter,
    alignRemovedSigns,
    theme,
    ViewPlugin.define((view) => {
      let reported = view.state.field(diffField).diff;
      const send = (state: EditorState) => {
        const report = reportOf(state);
        if (report) onReport(report);
      };
      send(view.state);
      return {
        update: (update) => {
          const next = update.state.field(diffField).diff;
          if (next === reported) return;
          reported = next;
          send(update.state);
        },
      };
    }),
  ];
}

/**
 * 印の付いた最初の行か、消えた行の先頭の位置。
 *
 * @param state - lineDiffExtension を入れたエディタの状態
 * @returns 差分が無いときは undefined
 */
export function firstDiffPosition(state: EditorState): number | undefined {
  const diff = state.field(diffField, false)?.diff;
  if (!diff) return undefined;
  // constraint: 行番号を Math.min の引数に展開しない。十数万行の差分で、引数の上限を超えて RangeError になる
  let first = Infinity;
  for (const line of diff.marks.keys()) first = Math.min(first, line);
  for (const { before } of diff.removed) first = Math.min(first, before);
  if (first === Infinity) return undefined;
  return state.doc.line(Math.min(first, state.doc.lines)).from;
}
