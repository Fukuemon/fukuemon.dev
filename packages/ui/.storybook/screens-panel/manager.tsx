/**
 * Storybook の仕様パネルの、manager の側の雛形。今の Story の画面と状態について、一覧、画像、詳細を別々にスクロールする列に並べる。
 *
 * 利用者のリポジトリ（例: `.storybook/screens-panel/manager.tsx`）へ panel-bar.tsx、panel-list.tsx、panel-shot.tsx、panel-detail.tsx、
 * panel-model.mts、panel-style.mts、behavior-editor.tsx、selection.mts、edit-behaviors.mts、local-file.mts と
 * `../playwright/element-locators.mts` と一緒に写し、
 * `.storybook/manager.ts` から `registerScreensPanel({ dataUrl: "screens-panel/panel.json" })` を呼ぶ。
 * panel.json は `build-screen-spec.mts --panel shared|local` が書き、Storybook の staticDirs で配る。
 *
 * - Story の `parameters.screens`（`screenId` と `stateId`）で、panel.json の画面と最初の状態を選ぶ。状態はパネルで切り替えられる。
 * - 行、画像の番号、画像の要素のどれを押しても選べる。「Story から選ぶ」にすると、プレビューに選択の層を置かせる。
 * - 移る先の画面の名前を押すと、Story はそのままで、パネルがその画面の仕様を出す。
 * - 共通レイアウト（`kind: layout`）の Story では、共通レイアウトの行を出す。画面の Story では、共通の領域がどの仕様にあるかを示す。
 * - local の panel.json のときだけ、原典の Markdown の行と、振る舞いの文の編集の欄（behavior-editor.tsx）を出す。共有用は閲覧だけにする。
 * - 色は Storybook の theme に従う。`colors` で、明暗ごとの色を上書きできる。
 * React は Storybook の manager が持つものを使う（`react` の import を manager が自分の React に差し替える）。
 */
// constraint: Storybook の manager の束は JSX を React.createElement に変えるので、React を名前で読み込む
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { STORY_RENDERED } from "storybook/internal/core-events";
import { AddonPanel } from "storybook/internal/components";
import { addons, types, useChannel, useParameter, useStorybookState } from "storybook/manager-api";
import * as theming from "storybook/theming";
import { BehaviorEditor, type UpdateSession } from "./behavior-editor.tsx";
import type { EditorSession } from "./local-file.mts";
import { PanelBar, type Fit } from "./panel-bar.tsx";
import { ElementView, type Navigate } from "./panel-detail.tsx";
import { PanelList } from "./panel-list.tsx";
import { NO_FILTER, filterElements, isPanelData, labelOf, viewportShowing, type Filter, type PanelData, type PanelScreen } from "./panel-model.mts";
import { PanelShot } from "./panel-shot.tsx";
import { panelCss, resolveColors, type ScreensPanelColorOverrides } from "./panel-style.mts";
import { PANEL_EVENTS, acceptsSelection, chooseCandidate, type Candidate, type ModeMessage, type SelectionResult } from "./selection.mts";

export type { ScreensPanelColorOverrides, ScreensPanelColors } from "./panel-style.mts";

const ADDON_ID = "screens-panel";

// constraint: Storybook 11.0.5 の "storybook/theming" の型は useTheme を持たないので、名前で取り出す（型定義を 2026-12-25 に確認）
const useManagerTheme = themeHook(theming);

function themeHook(module: object): () => unknown {
  const hook: unknown = Reflect.get(module, "useTheme");
  return typeof hook === "function" ? (): unknown => Reflect.apply(hook, undefined, []) : () => undefined;
}

/**
 * `registerScreensPanel` の設定。`dataUrl` は manager のページからの相対か絶対の URL。
 * `colors` は明暗ごとの色で、渡さない色は Storybook の theme に合わせる。
 */
export type ScreensPanelOptions = {
  dataUrl: string;
  title?: string;
  colors?: ScreensPanelColorOverrides;
};

type ScreensParameter = { screenId?: string; stateId?: string };
type LoadState = { kind: "loading" } | { kind: "error"; detail: string } | { kind: "ready"; data: PanelData; base: URL };
type Sessions = Record<string, EditorSession>;

/**
 * 仕様パネルを Storybook の manager に登録する。`.storybook/manager.ts` から 1 度だけ呼ぶ。
 *
 * @param options - panel.json の URL、タブの名前、色
 * @example
 * registerScreensPanel({ dataUrl: "screens-panel/panel.json", colors: { light: { primary: "#2b5a44" } } });
 */
export function registerScreensPanel(options: ScreensPanelOptions): void {
  addons.register(ADDON_ID, () => {
    addons.add(`${ADDON_ID}/panel`, {
      type: types.PANEL,
      title: options.title ?? "画面仕様",
      render: ({ active }) => (
        // constraint: 列ごとにスクロールするので、パネル全体のスクロールを外す
        <AddonPanel active={active ?? false} hasScrollbar={false}>
          <ScreensPanel dataUrl={options.dataUrl} colors={options.colors} />
        </AddonPanel>
      ),
    });
  });
}

function ScreensPanel({ dataUrl, colors }: { dataUrl: string; colors: ScreensPanelColorOverrides | undefined }): ReactElement {
  const load = usePanelData(dataUrl);
  const theme = useManagerTheme();
  const { storyId } = useStorybookState();
  const screens = useParameter<ScreensParameter>("screens");
  const [selecting, setSelecting] = useState(false);
  const [viewport, setViewport] = useState<string | undefined>(undefined);
  const [fit, setFit] = useState<Fit>("width");
  // constraint: Story と画面を替えても未保存の変更案を消さないため、編集の状態は画面 ID ごとにここで持つ
  const [sessions, setSessions] = useState<Sessions>({});
  const css = useMemo(() => panelCss(resolveColors(theme, colors)), [theme, colors]);

  const storyScreen = load.kind === "ready" ? load.data.screens.find((item) => item.id === screens?.screenId) : undefined;
  const message = messageOf(load, screens, storyScreen);

  return (
    <div className="sp" data-screens-panel="">
      <style>{css}</style>
      {load.kind === "ready" && storyScreen !== undefined ? (
        // constraint: Story を切り替えたら、選んだ行、状態、絞り込みを作り直す。effect で消すと、前の Story の表示で 1 度描く
        // constraint: storyId は parameters より先に変わるので、鍵に画面と状態を含める（Storybook 11.0.5 で 2026-12-25 にブラウザのテストで確認）
        <StoryPanel
          key={`${storyId} ${storyScreen.id} ${screens?.stateId ?? ""}`}
          storyId={storyId}
          data={load.data}
          base={load.base}
          storyScreen={storyScreen}
          storyStateId={screens?.stateId ?? ""}
          selecting={selecting}
          onSelecting={setSelecting}
          viewport={viewport}
          onViewport={setViewport}
          fit={fit}
          onFit={setFit}
          sessions={sessions}
          setSessions={setSessions}
        />
      ) : (
        <p className="sp-message">{message}</p>
      )}
    </div>
  );
}

function messageOf(load: LoadState, screens: ScreensParameter | undefined, screen: PanelScreen | undefined): string {
  if (load.kind === "loading") return "panel.json を読んでいる。";
  if (load.kind === "error") return `panel.json を読めない: ${load.detail}`;
  if (screens?.screenId === undefined) return "この Story には parameters.screens が無い。";
  return screen === undefined ? `画面 ${screens.screenId} が panel.json に無い。` : "";
}

type StoryPanelProps = {
  storyId: string;
  data: PanelData;
  base: URL;
  storyScreen: PanelScreen;
  storyStateId: string;
  selecting: boolean;
  onSelecting: (selecting: boolean) => void;
  viewport: string | undefined;
  onViewport: (name: string) => void;
  fit: Fit;
  onFit: (fit: Fit) => void;
  sessions: Sessions;
  setSessions: (next: (previous: Sessions) => Sessions) => void;
};

function StoryPanel(props: StoryPanelProps): ReactElement {
  const { storyId, data, storyScreen, storyStateId, selecting, setSessions } = props;
  const [view, setView] = useState<{ screenId: string; stateId: string }>({ screenId: storyScreen.id, stateId: storyStateId });
  const [result, setResult] = useState<SelectionResult | undefined>(undefined);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [hovered, setHovered] = useState<string | undefined>(undefined);
  const elements = useMemo(
    () =>
      storyScreen.elements.map((element) => ({
        name: element.name,
        kind: element.kind,
        ...(element.testid !== undefined ? { testid: element.testid } : {}),
        ...(element.parent !== undefined ? { parent: element.parent } : {}),
      })),
    [storyScreen],
  );

  const screen = data.screens.find((item) => item.id === view.screenId) ?? storyScreen;
  const otherScreen = screen.id !== storyScreen.id;
  const byViewport = screen.snapshots[view.stateId] ?? {};
  const viewports = data.viewportOrder.filter((name) => byViewport[name] !== undefined);
  const shownViewport = props.viewport !== undefined && viewports.includes(props.viewport) ? props.viewport : viewports[0];
  const snapshot = shownViewport === undefined ? undefined : byViewport[shownViewport];
  const shown = useMemo(() => filterElements(screen.elements, filter, snapshot?.bounds), [screen, filter, snapshot]);
  const element = screen.elements.find((item) => item.name === picked);
  const index = shown.findIndex((item) => item.name === picked);
  const layouts = screen.kind === "screen" ? data.screens.filter((item) => item.kind === "layout") : [];

  const showStoryScreen = useCallback((): void => {
    setView((previous) => (previous.screenId === storyScreen.id ? previous : { screenId: storyScreen.id, stateId: storyStateId }));
  }, [storyScreen, storyStateId]);

  const emit = useChannel(
    {
      [PANEL_EVENTS.selected]: (message: unknown) => {
        if (!acceptsSelection(storyId, message)) return;
        // constraint: プレビューの選択は Story の画面の行なので、別の画面を出していれば戻す
        showStoryScreen();
        setResult(message.result);
        setPicked(message.result.kind === "found" ? message.result.name : undefined);
      },
      [STORY_RENDERED]: (renderedId: unknown) => {
        if (renderedId === storyId) emit(PANEL_EVENTS.mode, modeMessage(storyId, selecting, storyScreen.kind, elements));
      },
    },
    [storyId, selecting, storyScreen, elements],
  );

  useEffect(() => {
    emit(PANEL_EVENTS.mode, modeMessage(storyId, selecting, storyScreen.kind, elements));
  }, [emit, storyId, selecting, storyScreen, elements]);

  /** 一覧と画像から選ぶ。前のクリックの結果（候補、あいまい、当たらない）は、選んだ行のものではないので消す。 */
  const pick = useCallback((name: string): void => {
    setResult(undefined);
    setPicked(name);
  }, []);

  /**
   * 候補から 1 行を選ぶ。行に見えている要素が 2 つ以上当たるときは、行を選ばず、あいまいと件数を出す。
   * 候補の一覧は、あいまいのときは消え、1 件のときは残る。
   */
  const pickCandidate = (candidate: Candidate): void => {
    const chosen = chooseCandidate(candidate);
    if (chosen.kind === "found") {
      setPicked(chosen.name);
      return;
    }
    setResult(chosen);
    setPicked(undefined);
  };

  const navigate: Navigate = (screenId, stateId, element) => {
    const target = data.screens.find((item) => item.id === screenId);
    if (target === undefined) return;
    if (screenId !== screen.id) {
      setResult(undefined);
      setPicked(undefined);
      setFilter(NO_FILTER);
    }
    const initial = screenId === storyScreen.id ? storyStateId : (target.states[0]?.id ?? "");
    setView({ screenId, stateId: stateId ?? initial });
    if (element === undefined) return;
    const viewportName = viewportShowing(target.snapshots[stateId ?? initial] ?? {}, data.viewportOrder, element, shownViewport);
    if (viewportName !== undefined) props.onViewport(viewportName);
  };

  const shownColumn = picked === undefined && (result === undefined || result.kind === "found") ? "list" : "detail";
  const columns = useRef<HTMLDivElement>(null);
  const returnTo = useRef<string | undefined>(undefined);

  // constraint: 狭い幅では一覧と詳細の片方を隠す。隠れた列の中にあったフォーカスは、見えている列へ移す
  useLayoutEffect(() => {
    const node = columns.current;
    const back = node?.querySelector<HTMLButtonElement>("button.sp-back");
    if (node === null || back === null || back === undefined) return;
    const row = returnTo.current;
    if (shownColumn === "list") {
      returnTo.current = undefined;
      if (row === undefined) return;
      [...node.querySelectorAll<HTMLButtonElement>("button[data-screens-panel-row]")].find((item) => item.dataset["screensPanelRow"] === row)?.focus();
      return;
    }
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest(".sp-side") !== null && !active.checkVisibility()) back.focus();
  }, [shownColumn, picked]);

  const clear = (): void => {
    returnTo.current = picked;
    setResult(undefined);
    setPicked(undefined);
  };

  const screenId = screen.id;
  const updateSession = useCallback<UpdateSession>(
    (next) => {
      setSessions((previous) => {
        const changed = next(previous[screenId]);
        const rest = Object.fromEntries(Object.entries(previous).filter(([id]) => id !== screenId));
        return changed === undefined ? rest : { ...rest, [screenId]: changed };
      });
    },
    [screenId, setSessions],
  );

  const step = (to: number): ReactElement => {
    const target = shown[index + to];
    return (
      <button type="button" className="sp-btn" disabled={index < 0 || target === undefined} onClick={() => target !== undefined && pick(target.name)}>
        {to < 0 ? "前へ" : "次へ"}
      </button>
    );
  };

  return (
    <div className="sp-in">
      <PanelBar
        screen={screen}
        stateId={view.stateId}
        storyStateId={otherScreen ? undefined : storyStateId}
        onState={(stateId) => setView({ screenId: screen.id, stateId })}
        viewports={viewports}
        viewport={shownViewport}
        onViewport={props.onViewport}
        fit={props.fit}
        onFit={props.onFit}
        selecting={selecting}
        onSelecting={props.onSelecting}
        otherScreen={otherScreen}
        onReturn={() => navigate(storyScreen.id, undefined)}
      />
      <div className="sp-cols" ref={columns} data-view={shownColumn}>
        <PanelList
          elements={screen.elements}
          shown={shown}
          bounds={snapshot?.bounds}
          filter={filter}
          onFilter={setFilter}
          picked={picked}
          onPick={pick}
          onHover={setHovered}
          footer={layouts.map((layout) => (
            <p key={layout.id} className="sp-note" data-screens-panel-layout={layout.id}>
              全ての画面に共通する領域は、共通レイアウト「{layout.title}」（{layout.id}）の Story で選ぶ。
            </p>
          ))}
        />
        <PanelShot
          base={props.base}
          snapshot={snapshot}
          stateId={view.stateId}
          elements={shown}
          picked={picked}
          hovered={hovered}
          fit={props.fit}
          onPick={pick}
          onHover={setHovered}
        />
        <div className="sp-detail-column sp-scroll">
          <div className="sp-step">
            <button type="button" className="sp-btn sp-back" onClick={clear}>
              一覧に戻る
            </button>
            {step(-1)}
            {step(1)}
            <span className="sp-count">
              {index < 0 ? "-" : index + 1} / {shown.length}
            </span>
          </div>
          <ResultView screen={screen} result={result} onPick={pickCandidate} />
          {element !== undefined ? (
            <ElementView
              element={element}
              screen={screen}
              screens={data.screens}
              shown={snapshot === undefined ? undefined : snapshot.bounds[element.name] !== undefined}
              stateId={view.stateId}
              navigate={navigate}
            />
          ) : result === undefined ? (
            <p className="sp-note">一覧の行か、画像の番号を押すと、ここに仕様を出す。</p>
          ) : null}
          {data.mode === "local" && screen.source !== undefined ? (
            // constraint: 画面ごとに作り直し、読み込みの誤りと書きかけの文を、ほかの画面の欄へ持ち越さない
            <BehaviorEditor
              key={screen.id}
              screen={{ id: screen.id, filePath: screen.filePath, source: screen.source }}
              element={element?.name}
              session={props.sessions[screen.id]}
              update={updateSession}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ResultView({ screen, result, onPick }: { screen: PanelScreen; result: SelectionResult | undefined; onPick: (candidate: Candidate) => void }): ReactElement | null {
  switch (result?.kind) {
    case "candidates":
      return (
        <section className="sp-result" data-screens-panel-candidates="">
          <h3>候補（1 つに決められない）</h3>
          <ul>
            {result.candidates.map((candidate) => (
              <li key={candidate.name}>
                <button type="button" className="sp-btn" data-screens-panel-candidate={candidate.name} onClick={() => onPick(candidate)}>
                  {candidate.matches > 1
                    ? `${labelOf(screen, candidate.name)}（見えている要素 ${String(candidate.matches)} 件）`
                    : labelOf(screen, candidate.name)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      );
    case "none":
      return (
        <div className="sp-result">
          <p>押した要素は、この画面の構成要素の表のどの行にも当たらない。</p>
        </div>
      );
    case "ambiguous":
      return (
        <div className="sp-result">
          <p data-screens-panel-ambiguous={result.name}>
            {`${result.name} の探し方に、見えている要素が ${String(result.matches)} 件当たるので、行を選ばない。撮影もこの状態では止まる。表の要素 ID か、Story の data-element を直す。`}
          </p>
        </div>
      );
    case "found":
    case undefined:
      return null;
  }
}

function modeMessage(storyId: string, selecting: boolean, screenKind: ModeMessage["screenKind"], elements: ModeMessage["elements"]): ModeMessage {
  return { storyId, selecting, screenKind, elements };
}

function usePanelData(dataUrl: string): LoadState {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  useEffect(() => {
    const url = new URL(dataUrl, document.baseURI);
    let cancelled = false;
    fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
        const data: unknown = await response.json();
        if (!isPanelData(data)) throw new Error("panel.json の形が違う");
        if (!cancelled) setState({ kind: "ready", data, base: url });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ kind: "error", detail: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [dataUrl]);
  return state;
}
