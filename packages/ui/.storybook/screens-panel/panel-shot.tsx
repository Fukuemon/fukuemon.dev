/**
 * 仕様パネルの画像の雛形。画像の上に番号と枠を重ね、番号か要素の上を押すと行を選ぶ。選んだ要素が見えなければ、その場所までスクロールする。
 *
 * 番号を出せない要素（`placeMarkers` の `numbered` が false）は、ふだんは薄い枠だけを出し、指すか選んだときに番号を出す。
 */
// constraint: Storybook の manager の束は JSX を React.createElement に変えるので、React を名前で読み込む
import React, { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { moveFocus, useTabStop } from "./panel-list.tsx";
import { hitElement, placeMarkers, type Bounds, type PanelElement, type Snapshot } from "./panel-model.mts";
import type { Fit } from "./panel-bar.tsx";

/** 選んだ要素の上に残す余白の下限（px）。 */
const SCROLL_MARGIN = 16;
const HALF = 2;

type Props = {
  base: URL;
  snapshot: Snapshot | undefined;
  stateId: string;
  elements: readonly PanelElement[];
  picked: string | undefined;
  hovered: string | undefined;
  fit: Fit;
  onPick: (name: string) => void;
  onHover: (name: string | undefined) => void;
};

/**
 * 画像の列。
 *
 * @param props - 画像、番号を出す要素、選んでいる行と指している行、画像の大きさと、操作の関数
 * @returns 画像の列
 * @example
 * <PanelShot base={base} snapshot={snapshot} stateId="form" elements={shown} fit="width" {...rest} />
 */
export function PanelShot(props: Props): ReactElement {
  const { snapshot, stateId, elements, picked, hovered, fit, onPick } = props;
  const scroll = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  // constraint: マウスが画像を離れると hovered は消えるので、キーボードのフォーカスがある番号は別に持つ
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const { onHover } = props;

  const empty = snapshot === undefined;

  useLayoutEffect(() => {
    const node = scroll.current;
    if (node === null) return undefined;
    const observer = new ResizeObserver(() => {
      // constraint: ほかのタブを出している間は大きさが 0 になるので、前の大きさを残す
      if (node.clientWidth > 0) setArea({ width: node.clientWidth, height: node.clientHeight });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [empty]);

  const size = snapshot?.viewport;
  const width = size === undefined ? 0 : Math.min(area.width, size.width, fit === "all" ? (area.height * size.width) / size.height : size.width);
  const scale = size === undefined ? 0 : width / size.width;
  const bounds: Record<string, Bounds> = snapshot?.bounds ?? {};
  const selected = picked === undefined ? undefined : bounds[picked];
  const top = selected === undefined ? undefined : selected[1] * scale;
  const height = selected === undefined ? 0 : selected[3] * scale;

  useLayoutEffect(() => {
    const node = scroll.current;
    if (node === null || top === undefined) return;
    if (top >= node.scrollTop && top + Math.min(height, node.clientHeight) <= node.scrollTop + node.clientHeight) return;
    node.scrollTop = Math.max(0, top - Math.max(SCROLL_MARGIN, (node.clientHeight - height) / HALF));
  }, [picked, top, height, area.height]);

  const inImage = elements.flatMap((element) => {
    const box = bounds[element.name];
    if (box === undefined) return [];
    const [x, y, boxWidth, boxHeight] = box;
    const parent = element.parent === undefined ? {} : { parent: element.parent };
    return [{ name: element.name, number: element.number, ...parent, x: x * scale, y: y * scale, width: boxWidth * scale, height: boxHeight * scale }];
  });
  const markers = snapshot === undefined || scale === 0 ? [] : placeMarkers(inImage, { width, height: snapshot.viewport.height * scale });
  const [stop, onStop] = useTabStop(markers.map((marker) => marker.name), picked);

  // constraint: 画像の上の点を指す操作と押す操作は、番号と行のボタンの補助なので、要素に役割を付けずに直接聞く
  useEffect(() => {
    const node = canvas.current;
    if (node === null || snapshot === undefined || scale === 0) return undefined;
    const names = elements.map((element) => element.name);
    /** 番号の上の操作はボタンが受けるので `null` を返す。 */
    const hitAt = (event: MouseEvent): { name: string | undefined } | null => {
      if (event.target instanceof Element && event.target.closest("button") !== null) return null;
      const rect = node.getBoundingClientRect();
      const point = { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
      return { name: hitElement(snapshot.bounds, names, point) };
    };
    const choose = (event: MouseEvent): void => {
      const hit = hitAt(event);
      if (hit?.name !== undefined) onPick(hit.name);
    };
    const point = (event: MouseEvent): void => {
      const hit = hitAt(event);
      if (hit !== null) onHover(hit.name);
    };
    const leave = (): void => onHover(undefined);
    node.addEventListener("click", choose);
    node.addEventListener("mousemove", point);
    node.addEventListener("mouseleave", leave);
    return () => {
      node.removeEventListener("click", choose);
      node.removeEventListener("mousemove", point);
      node.removeEventListener("mouseleave", leave);
    };
  }, [snapshot, scale, elements, onPick, onHover]);

  if (snapshot === undefined) {
    return (
      <div className="sp-shot sp-scroll">
        <p className="sp-note" data-screens-panel-no-image="">
          状態 {stateId} の画像が無い。一覧と詳細は読める。
        </p>
      </div>
    );
  }

  const boxOf = (name: string, hover: boolean): ReactElement | null => {
    const box = bounds[name];
    if (box === undefined) return null;
    const [x, y, boxWidth, boxHeight] = box;
    return (
      <div
        key={`${name}-${String(hover)}`}
        className="sp-box"
        {...(hover ? { "data-hover": "" } : { "data-screens-panel-box": "" })}
        style={{ left: x * scale, top: y * scale, width: boxWidth * scale, height: boxHeight * scale }}
      />
    );
  };

  return (
    <div className="sp-shot sp-scroll" ref={scroll} data-screens-panel-shot="">
      <div className="sp-canvas" ref={canvas} style={{ width, height: snapshot.viewport.height * scale }}>
        <img src={new URL(snapshot.imageSrc, props.base).href} alt={`状態 ${stateId} の画像（${snapshot.viewport.name}）`} />
        {picked === undefined ? null : boxOf(picked, false)}
        {hovered === undefined || hovered === picked ? null : boxOf(hovered, true)}
        {focused === undefined || focused === picked || focused === hovered ? null : boxOf(focused, true)}
        <fieldset data-sp-group="" aria-label="画像の番号">
          {markers.map((marker) => {
            const front = marker.name === hovered || marker.name === focused;
            const shownNumber = marker.numbered || front || marker.name === picked;
            const box = bounds[marker.name] ?? [0, 0, 0, 0];
            return (
              <button
                key={marker.name}
                type="button"
                className="sp-mark"
                data-screens-panel-mark={marker.name}
                data-sp-item={marker.name}
                {...(shownNumber ? {} : { "data-thin": "" })}
                {...(front ? { "data-front": "" } : {})}
                {...(marker.numbered ? {} : { "data-through": "" })}
                aria-pressed={marker.name === picked}
                aria-label={`${marker.number} ${marker.name}`}
                title={`${marker.number} ${marker.name}`}
                tabIndex={marker.name === stop ? 0 : -1}
                style={
                  shownNumber
                    ? { left: marker.left, top: marker.top, width: marker.width }
                    : { left: box[0] * scale, top: box[1] * scale, width: box[2] * scale, height: box[3] * scale }
                }
                onClick={() => onPick(marker.name)}
                onKeyDown={(event) => moveFocus(event, true)}
                onFocus={() => {
                  onStop(marker.name);
                  setFocused(marker.name);
                  onHover(marker.name);
                }}
                onBlur={() => {
                  setFocused(undefined);
                  onHover(undefined);
                }}
                onMouseEnter={() => onHover(marker.name)}
                onMouseLeave={() => onHover(undefined)}
              >
                {shownNumber ? marker.number : null}
              </button>
            );
          })}
        </fieldset>
      </div>
    </div>
  );
}
