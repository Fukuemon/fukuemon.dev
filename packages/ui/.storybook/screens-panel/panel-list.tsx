/**
 * 仕様パネルの一覧の雛形。絞り込みの欄と、構成番号を付けた行を出す。
 * Tab で止まる行は 1 つにし、矢印、Home、End で行を移り、Enter で選ぶ。
 */
// constraint: Storybook の manager の束は JSX を React.createElement に変えるので、React を名前で読み込む
import React, { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { NO_FILTER, nextIndex, type Bounds, type Filter, type PanelElement } from "./panel-model.mts";

type Props = {
  elements: readonly PanelElement[];
  shown: readonly PanelElement[];
  bounds: Record<string, Bounds> | undefined;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  picked: string | undefined;
  onPick: (name: string) => void;
  onHover: (name: string | undefined) => void;
  footer: ReactNode;
};

/**
 * 矢印、Home、End で、同じ群れの次の項目へフォーカスを移す。群れは `data-sp-group`、項目は `data-sp-item` で示す。
 *
 * @param event - 項目のキーの操作
 * @param horizontal - 左右の矢印でも移るなら true
 * @example
 * <button data-sp-item="A" onKeyDown={(event) => moveFocus(event, false)} />
 */
export function moveFocus(event: KeyboardEvent<HTMLButtonElement>, horizontal: boolean): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const items = [...(event.currentTarget.closest("[data-sp-group]")?.querySelectorAll<HTMLButtonElement>("button[data-sp-item]") ?? [])];
  const next = nextIndex(event.key, items.indexOf(event.currentTarget), items.length, horizontal);
  if (next === undefined) return;
  // constraint: Storybook のショートカットと列のスクロールに同じキーを渡さない
  event.preventDefault();
  event.stopPropagation();
  items[next]?.focus();
}

/**
 * Tab で止まる項目を 1 つに決める。フォーカスを移した項目にし、行を選び直したら選んだ行にする。
 * 戻り値の関数は、項目の `onFocus` で呼ぶ。
 *
 * @param names - 群れの項目の名前（並びの順）
 * @param picked - 選んでいる行
 * @returns Tab で止まる項目の名前と、フォーカスを受けた項目を控える関数
 * @example
 * const [stop, onStop] = useTabStop(shown.map((element) => element.name), picked);
 */
export function useTabStop(names: readonly string[], picked: string | undefined): [string | undefined, (name: string) => void] {
  const [focused, setFocused] = useState<{ name: string; picked: string | undefined } | undefined>(undefined);
  const kept = focused !== undefined && focused.picked === picked ? focused.name : picked;
  const stop = kept !== undefined && names.includes(kept) ? kept : names[0];
  return [stop, (name) => setFocused({ name, picked })];
}

/**
 * 絞り込みの欄と、構成要素の行。
 *
 * @param props - 全ての行、絞り込んだ行、出している画像の枠、選んでいる行と、操作の関数
 * @returns 一覧の列
 * @example
 * <PanelList elements={screen.elements} shown={shown} bounds={snapshot?.bounds} filter={filter} {...rest} />
 */
export function PanelList(props: Props): ReactElement {
  const { elements, shown, bounds, filter, picked } = props;
  const scroll = useRef<HTMLDivElement>(null);
  const tagId = useId();
  const kinds = [...new Set(elements.map((element) => element.kind))];
  const [stop, onStop] = useTabStop(shown.map((element) => element.name), picked);
  const shownCount = bounds === undefined ? 0 : elements.filter((element) => bounds[element.name] !== undefined).length;

  useEffect(() => {
    scroll.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [picked]);

  return (
    <div className="sp-side">
      <div className="sp-filter">
        <input
          className="sp-search"
          type="search"
          value={filter.query}
          placeholder="名前、文、要素 ID で絞り込む"
          aria-label="構成要素を絞り込む"
          onChange={(event) => props.onFilter({ ...filter, query: event.target.value })}
        />
        <fieldset className="sp-seg" aria-label="種別で絞り込む">
          {kinds.map((kind) => {
            const on = filter.kinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                className="sp-btn"
                aria-pressed={on}
                onClick={() => props.onFilter({ ...filter, kinds: on ? filter.kinds.filter((item) => item !== kind) : [...filter.kinds, kind] })}
              >
                {kind}
              </button>
            );
          })}
        </fieldset>
        {bounds === undefined ? null : (
          <label className="sp-check">
            <input type="checkbox" checked={filter.onlyShown} onChange={(event) => props.onFilter({ ...filter, onlyShown: event.target.checked })} />
            写っている {shownCount} 件だけ
          </label>
        )}
        <output className="sp-count" data-screens-panel-count="">
          {shown.length} / {elements.length} 件
        </output>
      </div>
      <div className="sp-scroll" ref={scroll}>
        {shown.length === 0 ? (
          <p className="sp-note">
            当たる構成要素が無い。
            <button type="button" className="sp-btn" onClick={() => props.onFilter(NO_FILTER)}>
              絞り込みを外す
            </button>
          </p>
        ) : null}
        <ul className="sp-rows" data-screens-panel-rows="" data-sp-group="" aria-label="構成要素">
          {shown.map((element, index) => {
            const off = bounds !== undefined && bounds[element.name] === undefined;
            const describedBy = `${tagId}-${String(index)}`;
            return (
              <li key={element.name}>
                <button
                  type="button"
                  className="sp-row"
                  data-screens-panel-row={element.name}
                  data-sp-item={element.name}
                  {...(element.parent === undefined ? {} : { "data-child": "" })}
                  {...(off ? { "data-off": "" } : {})}
                  aria-current={element.name === picked}
                  aria-label={`${element.number} ${element.name}`}
                  aria-describedby={describedBy}
                  tabIndex={element.name === stop ? 0 : -1}
                  onClick={() => props.onPick(element.name)}
                  onKeyDown={(event) => moveFocus(event, false)}
                  onFocus={() => {
                    onStop(element.name);
                    props.onHover(element.name);
                  }}
                  onBlur={() => props.onHover(undefined)}
                  onMouseEnter={() => props.onHover(element.name)}
                  onMouseLeave={() => props.onHover(undefined)}
                >
                  <span className="sp-num">{element.number}</span>
                  <span className="sp-name">{element.name}</span>
                  <span className="sp-tag" id={describedBy}>
                    {off ? "写っていない" : element.kind}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {props.footer}
      </div>
    </div>
  );
}
