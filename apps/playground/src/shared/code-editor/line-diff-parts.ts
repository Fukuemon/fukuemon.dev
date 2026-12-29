import { GutterMarker, WidgetType } from "@codemirror/view";

import type { LineMark } from "../lib/line-diff.logic";

/** 左端の印の種類。 */
export type SignKind = LineMark | "remove";

const SIGNS: Record<SignKind, string> = { add: "+", change: "~", remove: "−" };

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

/** 左端の 1 行分の印。rows を渡すと、同じ印を縦に並べる。 */
export class Sign extends GutterMarker {
  override elementClass: string;
  readonly kinds: readonly SignKind[];
  readonly rows: number;

  constructor(kinds: readonly SignKind[], rows = 1) {
    super();
    this.kinds = kinds;
    this.rows = rows;
    this.elementClass = `cm-diffSign cm-diffSign-${kinds[0] ?? "remove"}`;
  }

  override eq(other: Sign): boolean {
    return other.rows === this.rows && other.kinds.join() === this.kinds.join();
  }

  override toDOM(): Node {
    const root = document.createElement("div");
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
