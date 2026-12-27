/**
 * 仕様パネルの帯の雛形。画面の名前、状態、画像の幅と大きさ、Story の要素を選ぶ切り替えを出す。
 * Story と別の画面の仕様を出している間は、そのことと、戻るボタンを帯の下に出す。
 */
// constraint: Storybook の manager の束は JSX を React.createElement に変えるので、React を名前で読み込む
import React, { type ReactElement } from "react";
import type { PanelScreen } from "./panel-model.mts";
import type { ScreenKind } from "./selection.mts";

const KIND_LABELS: Record<ScreenKind, string> = { screen: "画面", dialog: "ダイアログ", layout: "共通レイアウト" };
const FITS = [
  ["width", "幅に合わせる"],
  ["all", "全体"],
] as const;

/** 画像の大きさ。`width` は列の幅に合わせ、`all` は画像の全体を収める。 */
export type Fit = (typeof FITS)[number][0];

type Props = {
  screen: PanelScreen;
  stateId: string;
  storyStateId: string | undefined;
  onState: (stateId: string) => void;
  viewports: readonly string[];
  viewport: string | undefined;
  onViewport: (name: string) => void;
  fit: Fit;
  onFit: (fit: Fit) => void;
  selecting: boolean;
  onSelecting: (selecting: boolean) => void;
  otherScreen: boolean;
  onReturn: () => void;
};

/**
 * パネルの帯。
 *
 * @param props - 画面と状態と画像の切り替え
 * @returns 帯
 * @example
 * <PanelBar screen={screen} stateId="form" storyStateId="form" onState={setState} {...rest} />
 */
export function PanelBar(props: Props): ReactElement {
  const { screen, stateId, storyStateId, viewports, viewport, fit, selecting, otherScreen } = props;
  const listed = screen.states.some((state) => state.id === stateId);
  return (
    <>
      <div className="sp-bar">
        <span className="sp-title">
          {KIND_LABELS[screen.kind]} {screen.title}（{screen.id}）
        </span>
        <label className="sp-label">
          状態
          <select className="sp-select" aria-label="状態" value={stateId} onChange={(event) => props.onState(event.target.value)}>
            {screen.states.map((state) => (
              <option key={state.id} value={state.id}>
                {`${state.label}（${state.id}）${screen.snapshots[state.id] === undefined ? "・未撮影" : ""}${state.id === storyStateId ? "・Story の状態" : ""}`}
              </option>
            ))}
            {listed ? null : <option value={stateId}>{stateId === "" ? "（指定無し）" : stateId}</option>}
          </select>
        </label>
        {storyStateId !== undefined && storyStateId !== stateId ? (
          <button type="button" className="sp-btn" onClick={() => props.onState(storyStateId)}>
            Story の状態に戻す
          </button>
        ) : null}
        {viewports.length > 1 ? (
          <fieldset className="sp-seg" aria-label="画像の幅">
            {viewports.map((name) => (
              <button key={name} type="button" className="sp-btn" aria-pressed={name === viewport} onClick={() => props.onViewport(name)}>
                {name}
              </button>
            ))}
          </fieldset>
        ) : null}
        {viewport === undefined ? null : (
          <fieldset className="sp-seg sp-fit" aria-label="画像の大きさ">
            {FITS.map(([value, label]) => (
              <button key={value} type="button" className="sp-btn" aria-pressed={value === fit} onClick={() => props.onFit(value)}>
                {label}
              </button>
            ))}
          </fieldset>
        )}
        <span className="sp-grow" />
        <button type="button" className="sp-btn" aria-pressed={selecting} onClick={() => props.onSelecting(!selecting)}>
          Story から選ぶ
        </button>
      </div>
      {otherScreen ? (
        <output className="sp-other" data-screens-panel-other={screen.id}>
          <span>
            Story の画面とは別の{KIND_LABELS[screen.kind]}「{screen.title}」の仕様を出している。
          </span>
          <button type="button" className="sp-btn" onClick={props.onReturn}>
            Story の画面に戻る
          </button>
        </output>
      ) : null}
    </>
  );
}
