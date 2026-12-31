import { type RefObject, useLayoutEffect, useState } from "react";

/** 入力欄の上にあるタブの帯。帯を持つ側が、隠すかを受けて描く。 */
export type SqlTabBand = {
  /** 帯の `role="tablist"` の要素を中に持つ要素。 */
  root: RefObject<HTMLElement | null>;
  /** 隠すかが変わると呼ぶ。隠した帯は、高さを測れるように、場所だけを空けて残す。 */
  onHidden: (hidden: boolean) => void;
};

/** 高さ height のペインで、入力欄の見える範囲に 1 行の全体が収まるか。カーソルの位置とスクロールの量は使わない。 */
function fitsLine(pane: Element, editor: Element, height: number): boolean {
  const scroller = editor.querySelector(".cm-scroller");
  const content = scroller?.querySelector(".cm-content");
  const line = content?.querySelector(".cm-line");
  if (!scroller || !content || !line) return true;
  const top = scroller.getBoundingClientRect().top - pane.getBoundingClientRect().top;
  const lineBottom =
    Number.parseFloat(getComputedStyle(content).paddingTop) +
    Number.parseFloat(getComputedStyle(line).lineHeight);
  return height - top >= lineBottom;
}

type FitParts = {
  pane: Element;
  editor: HTMLElement;
  body: Element;
  row: HTMLElement;
  tabs: HTMLElement | null | undefined;
};

/** 今の表示を測り、focused にフォーカスがあるときに、実行の行とタブの帯を隠すかを返す。 */
function judgeHidden({ pane, editor, body, row, tabs }: FitParts, focused: Element | null) {
  const { flexShrink, minHeight } = getComputedStyle(editor);
  // constraint: 行を隠している間の下限は `min(<px>, 100%)` の形になるので、px の値を取り出す
  const floor = Number.parseFloat(minHeight.replace("min(", ""));
  const editorHeight = flexShrink === "0" ? editor.offsetHeight : floor;
  // constraint: 下の余白はペインの外に出ても行が見えるので、数えない
  const paddingTop = Number.parseFloat(getComputedStyle(body).paddingTop);
  const tabsHeight =
    tabs && getComputedStyle(tabs).position === "absolute"
      ? tabs.getBoundingClientRect().height
      : 0;
  const height = Math.round(pane.getBoundingClientRect().height - tabsHeight);
  const held = row.contains(focused) || row.querySelector('[aria-expanded="true"]') !== null;
  const hidden = !held && editorHeight + paddingTop + row.offsetHeight > height;
  return {
    row: hidden,
    band: hidden && !tabs?.contains(focused) && !fitsLine(pane, editor, height),
  };
}

/**
 * 要素の大きさ、行の中の説明の開閉、行と帯のフォーカスの移動を見て、隠すかを測り直して onRow と band に渡す。始めにも 1 回測る。
 * ペインを表示していない間は呼ばない。
 *
 * @returns 見るのをやめて帯を出す関数。ペインに入力欄と実行の行が無いときは undefined
 */
function watchFit(
  pane: HTMLElement,
  band: SqlTabBand | undefined,
  onRow: (hidden: boolean) => void,
): (() => void) | undefined {
  const editor = pane.firstElementChild;
  const body = pane.lastElementChild;
  const row = body?.firstElementChild;
  if (!(editor instanceof HTMLElement) || !body || !(row instanceof HTMLElement)) return;
  const tabs = band?.root.current?.querySelector<HTMLElement>('[role="tablist"]');
  const measure = (focused: Element | null = document.activeElement) => {
    if (pane.getClientRects().length === 0) return;
    const hidden = judgeHidden({ pane, editor, body, row, tabs }, focused);
    onRow(hidden.row);
    band?.onHidden(hidden.band);
  };
  const onFocusOut = (event: FocusEvent) => {
    // constraint: ウィンドウが非アクティブになる focusout では、要素にフォーカスが残る
    if (!event.relatedTarget && !document.hasFocus()) return;
    measure(event.relatedTarget instanceof Element ? event.relatedTarget : null);
  };
  const resize = new ResizeObserver(() => measure());
  for (const element of [pane, editor, row]) resize.observe(element);
  const expanded = new MutationObserver(() => measure());
  expanded.observe(row, { attributeFilter: ["aria-expanded"], subtree: true });
  row.addEventListener("focusout", onFocusOut);
  tabs?.addEventListener("focusout", onFocusOut);
  measure();
  return () => {
    resize.disconnect();
    expanded.disconnect();
    row.removeEventListener("focusout", onFocusOut);
    tabs?.removeEventListener("focusout", onFocusOut);
    band?.onHidden(false);
  };
}

/**
 * ペインが低いときに、実行のボタンの行とタブの帯を隠すかを決める。
 * px のしきい値を持たず、そのときの文字の大きさで測った値を比べる。
 * 行は、入力欄の下限、上の余白、行の高さがペインに収まらないときに隠す。
 * 帯は、行を隠しても、帯を出した状態で見える入力欄に打っている行の全体が収まらないときに隠す。
 * 帯を隠した分の高さは引いて比べるので、隠した結果で判定が戻らない。
 * 行にフォーカスがある間と、行の中の説明を開いている間は、行を隠さない。帯にフォーカスがある間は、帯を隠さない。
 *
 * @param root - 入力欄の包みを最初の子、実行の行の包みを最後の子に持つ要素
 * @param active - false の間は測らず、どちらも隠さない
 * @param band - 行を隠しても打っている行の全体が見えないときに隠すタブの帯
 * @returns 実行のボタンの行を隠すときは true。ペインを表示していなくて測れないときは直前の値
 */
export function useTypingFit(
  root: RefObject<HTMLDivElement | null>,
  active: boolean,
  band: SqlTabBand | undefined,
): boolean {
  const [rowHidden, setRowHidden] = useState(false);
  useLayoutEffect(
    () => (active && root.current ? watchFit(root.current, band, setRowHidden) : undefined),
    [root, active, band],
  );
  return active && rowHidden;
}
