import { type EditorView, GutterMarker, ViewPlugin, WidgetType } from "@codemirror/view";

import type { LineMark } from "../lib/line-diff.logic";

/** 左端の印の種類。 */
export type SignKind = LineMark | "remove";

const SIGNS: Record<SignKind, string> = { add: "+", change: "~", remove: "−" };

/** 消えた行の左端の印の、まとまりのクラス */
const REMOVED_SIGNS = "cm-diffRemovedSigns";

/** 行の間に並べる、消えた行。編集できない。 */
export class RemovedLines extends WidgetType {
  readonly lines: readonly string[];

  constructor(lines: readonly string[]) {
    super();
    this.lines = lines;
  }

  override eq(other: RemovedLines): boolean {
    return other.lines.join("\n") === this.lines.join("\n");
  }

  toDOM(): HTMLElement {
    const root = document.createElement("div");
    root.className = "cm-removedLines";
    // constraint: 読み上げはエディタの外の一覧が受け持つ。ここも読むと、同じ行が 2 度読まれる
    root.setAttribute("aria-hidden", "true");
    for (const text of this.lines) {
      const line = root.appendChild(document.createElement("div"));
      line.className = "cm-removedLine";
      line.textContent = text === "" ? " " : text;
    }
    return root;
  }
}

/** 左端の 1 行分の印。消えた行の印は rows にまとまりの行数を渡し、同じ印を縦に並べる。 */
export class Sign extends GutterMarker {
  override elementClass: string;
  readonly kinds: readonly SignKind[];
  readonly rows: number;
  readonly removed: boolean;

  constructor(kinds: readonly SignKind[], rows?: number) {
    super();
    this.kinds = kinds;
    this.rows = rows ?? 1;
    this.removed = rows !== undefined;
    this.elementClass = `cm-diffSign cm-diffSign-${kinds[0] ?? "remove"}`;
  }

  override eq(other: Sign): boolean {
    return (
      other.rows === this.rows &&
      other.removed === this.removed &&
      other.kinds.join() === this.kinds.join()
    );
  }

  override toDOM(): Node {
    const root = document.createElement("div");
    if (this.removed) root.className = REMOVED_SIGNS;
    for (let row = 0; row < this.rows; row++) {
      const line = root.appendChild(document.createElement("div"));
      for (const kind of this.kinds) {
        const sign = line.appendChild(document.createElement("span"));
        sign.className = `cm-diffSign-${kind}-text`;
        sign.textContent = SIGNS[kind];
      }
    }
    return root;
  }
}

/**
 * 消えた行の左端の印の高さを、それぞれの消えた行の高さにそろえる拡張。
 * 折り返さないときは高さを指定しない。
 */
export const alignRemovedSigns = ViewPlugin.define((view) => {
  let aligned = false;
  const measure = {
    read: () => {
      const wraps = view.lineWrapping;
      if (!wraps && !aligned) return [];
      aligned = wraps;
      const signs = view.dom.querySelectorAll(`.${REMOVED_SIGNS}`);
      const { from, to } = view.viewport;
      // constraint: 本文はカーソルの行を描画の範囲の外でも描くが、左端の印は範囲の中だけなので、範囲の外を除いて組にする
      const widgets = [...view.contentDOM.querySelectorAll<HTMLElement>(".cm-removedLines")].filter(
        (widget) => {
          const position = view.posAtDOM(widget);
          return position >= from && position <= to;
        },
      );
      return widgets.map((widget, index) => ({
        sign: signs[index],
        heights: wraps
          ? [...widget.children].map((line) => line.getBoundingClientRect().height / view.scaleY)
          : [],
      }));
    },
    write: (groups: { sign: Element | undefined; heights: number[] }[]) => {
      for (const { sign, heights } of groups) {
        [...(sign?.children ?? [])].forEach((row, index) => {
          const height = heights[index];
          if (row instanceof HTMLElement) {
            row.style.height = height === undefined ? "" : `${height}px`;
          }
        });
      }
    },
  };
  const schedule = (target: EditorView) => target.requestMeasure(measure);
  schedule(view);
  return { update: () => schedule(view) };
});
