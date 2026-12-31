import { type RefObject, useLayoutEffect, useState } from "react";

/** 入力欄の上にあるタブの帯。帯を持つ側が、隠すかを受けて描く。 */
export type SqlTabBand = {
  /** 帯の `role="tablist"` の要素を中に持つ要素。 */
  root: RefObject<HTMLElement | null>;
  /** 隠すかが変わると呼ぶ。隠した帯は、高さを測れるように、場所だけを空けて残す。 */
  onHidden: (hidden: boolean) => void;
};

/**
 * ペインが低いときに、実行のボタンの行とタブの帯を隠すかを決める。
 * px のしきい値を持たず、そのときの文字の大きさでの入力欄の下限、上の余白、行の高さを測って比べる。
 * 帯を隠した分の高さは引いて比べるので、隠した結果で判定が戻らない。
 * 行にフォーカスがある間と、行の中の説明を開いている間は、行を隠さない。
 *
 * @param root - 入力欄の包みを最初の子、実行の行の包みを最後の子に持つ要素
 * @param active - false の間は測らず、どちらも隠さない
 * @param band - 行を隠しても入力欄が足りないときに隠すタブの帯
 * @returns 実行のボタンの行を隠すときは true。ペインを表示していなくて測れないときは直前の値
 */
export function useTypingFit(
  root: RefObject<HTMLDivElement | null>,
  active: boolean,
  band: SqlTabBand | undefined,
): boolean {
  const [rowHidden, setRowHidden] = useState(false);
  const bandRoot = band?.root;
  const onBandHidden = band?.onHidden;
  useLayoutEffect(() => {
    const pane = root.current;
    const editor = pane?.firstElementChild;
    const body = pane?.lastElementChild;
    const row = body?.firstElementChild;
    if (!active || !(editor instanceof HTMLElement) || !body || !(row instanceof HTMLElement)) {
      return;
    }
    const tabs = bandRoot?.current?.querySelector<HTMLElement>('[role="tablist"]');
    const measure = (focused: Element | null = document.activeElement) => {
      if (pane.clientHeight === 0) return;
      const { flexShrink, minHeight } = getComputedStyle(editor);
      const editorHeight = flexShrink === "0" ? editor.offsetHeight : Number.parseFloat(minHeight);
      // constraint: 下の余白はペインの外に出ても行が見えるので、数えない
      const paddingTop = Number.parseFloat(getComputedStyle(body).paddingTop);
      const tabsHeight =
        tabs && getComputedStyle(tabs).position === "absolute"
          ? tabs.getBoundingClientRect().height
          : 0;
      const height = Math.round(pane.getBoundingClientRect().height - tabsHeight);
      const held = row.contains(focused) || row.querySelector('[aria-expanded="true"]') !== null;
      const hidden = !held && editorHeight + paddingTop + row.offsetHeight > height;
      setRowHidden(hidden);
      onBandHidden?.(hidden && editorHeight > height);
    };
    const onFocusOut = (event: FocusEvent) => {
      measure(event.relatedTarget instanceof Element ? event.relatedTarget : null);
    };
    const resize = new ResizeObserver(() => measure());
    for (const element of [pane, editor, row]) resize.observe(element);
    const expanded = new MutationObserver(() => measure());
    expanded.observe(row, { attributeFilter: ["aria-expanded"], subtree: true });
    row.addEventListener("focusout", onFocusOut);
    measure();
    return () => {
      resize.disconnect();
      expanded.disconnect();
      row.removeEventListener("focusout", onFocusOut);
      onBandHidden?.(false);
    };
  }, [root, active, bandRoot, onBandHidden]);
  return active && rowHidden;
}
