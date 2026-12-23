/**
 * Storybook の仕様パネルの、manager の側の雛形。今の Story の画面と状態について、選んだ構成要素の画像と仕様を出す。
 *
 * 利用者のリポジトリ（例: `.storybook/screens-panel/manager.tsx`）へ selection.mts、behavior-editor.tsx、edit-behaviors.mts、local-file.mts と
 * `../playwright/element-locators.mts` と一緒に写し、
 * `.storybook/manager.ts` から `registerScreensPanel({ dataUrl: "screens-panel/panel.json" })` を呼ぶ。
 * panel.json は `build-screen-spec.mts --panel shared|local` が書き、Storybook の staticDirs で配る。
 *
 * - Story の `parameters.screens`（`screenId` と `stateId`）で、panel.json の画面と状態の画像を選ぶ。
 * - 「選択」にすると、プレビューに選択の層を置かせる。プレビューで要素を押すか、行の一覧から選ぶ。
 * - 画像の幅は、設定の並びで先頭の幅を出し、ほかの幅へ切り替えられる。
 * - local の panel.json のときだけ、原典の Markdown の行と、振る舞いの文の編集の欄（behavior-editor.tsx）を出す。共有用は閲覧だけにする。
 * React は Storybook の manager が持つものを使う（`react` の import を manager が自分の React に差し替える）。
 */
// constraint: Storybook の manager の束は JSX を React.createElement に変えるので、React を名前で読み込む
import React, { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { STORY_RENDERED } from "storybook/internal/core-events";
import { AddonPanel } from "storybook/internal/components";
import { addons, types, useChannel, useParameter, useStorybookState } from "storybook/manager-api";
import { BehaviorEditor, type UpdateSession } from "./behavior-editor.tsx";
import type { EditorSession } from "./local-file.mts";
import { PANEL_EVENTS, acceptsSelection, chooseCandidate, type Candidate, type ModeMessage, type SelectionResult } from "./selection.mts";

const ADDON_ID = "screens-panel";
const BOX_COLOR = "#e11d48";
const PERCENT = 100;

/** `registerScreensPanel` の設定。`dataUrl` は manager のページからの相対か絶対の URL。 */
export type ScreensPanelOptions = {
  dataUrl: string;
  title?: string;
};

type Bounds = [number, number, number, number];
type Snapshot = { imageSrc: string; viewport: { name: string; width: number; height: number }; bounds: Record<string, Bounds> };
type ActionStep =
  | { type: "api"; api: { rawRef: string } }
  | { type: "transition"; transition: { targetScreenId: string; targetStateId?: string } }
  | { type: "open-dialog"; dialog: { dialogId: string } }
  | { type: "close-dialog" }
  | { type: "go-back" }
  | { type: "set-state"; stateChange: { stateId: string } }
  | { type: "note"; text: string };
type PanelElement = {
  name: string;
  kind: string;
  testid?: string;
  overview: string[];
  visibilityConditions: string[];
  enabledConditions: string[];
  inputConditions: string[];
  operations: { trigger: string; actions: ActionStep[] }[];
};
type PanelScreen = {
  id: string;
  title: string;
  kind: "screen" | "dialog";
  filePath: string;
  states: { id: string; label: string }[];
  elements: PanelElement[];
  snapshots: Record<string, Record<string, Snapshot>>;
  source?: { sha256: string; elements: Record<string, { row: number; detail?: number }> };
};
type PanelData = { mode: "shared" | "local"; viewportOrder: string[]; screens: PanelScreen[] };
type ScreensParameter = { screenId?: string; stateId?: string };
type LoadState = { kind: "loading" } | { kind: "error"; detail: string } | { kind: "ready"; data: PanelData; base: URL };

/**
 * 仕様パネルを Storybook の manager に登録する。`.storybook/manager.ts` から 1 度だけ呼ぶ。
 *
 * @param options - panel.json の URL とタブの名前
 * @example
 * registerScreensPanel({ dataUrl: "screens-panel/panel.json" });
 */
export function registerScreensPanel(options: ScreensPanelOptions): void {
  addons.register(ADDON_ID, () => {
    addons.add(`${ADDON_ID}/panel`, {
      type: types.PANEL,
      title: options.title ?? "画面仕様",
      render: ({ active }) => (
        <AddonPanel active={active ?? false}>
          <ScreensPanel dataUrl={options.dataUrl} />
        </AddonPanel>
      ),
    });
  });
}

function ScreensPanel({ dataUrl }: { dataUrl: string }): ReactElement {
  const load = usePanelData(dataUrl);
  const { storyId } = useStorybookState();
  const screens = useParameter<ScreensParameter>("screens");
  const [selecting, setSelecting] = useState(false);
  const [result, setResult] = useState<SelectionResult | undefined>(undefined);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [viewport, setViewport] = useState<string | undefined>(undefined);
  // constraint: Story と選んだ行を替えても未保存の変更案を消さないため、編集の状態は画面 ID ごとにここで持つ
  const [sessions, setSessions] = useState<Record<string, EditorSession>>({});

  const screen = load.kind === "ready" ? load.data.screens.find((item) => item.id === screens?.screenId) : undefined;
  const elements = useMemo(
    () => (screen?.elements ?? []).map((element) => ({ name: element.name, kind: element.kind, ...(element.testid !== undefined ? { testid: element.testid } : {}) })),
    [screen],
  );
  const screenKind = screen?.kind ?? "screen";
  const screenId = screen?.id;
  const updateSession = useCallback<UpdateSession>(
    (next) => {
      if (screenId === undefined) return;
      setSessions((previous) => {
        const changed = next(previous[screenId]);
        const rest = Object.fromEntries(Object.entries(previous).filter(([id]) => id !== screenId));
        return changed === undefined ? rest : { ...rest, [screenId]: changed };
      });
    },
    [screenId],
  );

  const emit = useChannel(
    {
      [PANEL_EVENTS.selected]: (message: unknown) => {
        if (!acceptsSelection(storyId, message)) return;
        setResult(message.result);
        setPicked(message.result.kind === "found" ? message.result.name : undefined);
      },
      [STORY_RENDERED]: (renderedId: unknown) => {
        if (renderedId === storyId) emit(PANEL_EVENTS.mode, modeMessage(storyId, selecting, screenKind, elements));
      },
    },
    [storyId, selecting, screenKind, elements],
  );

  // constraint: Story を切り替えたら、前の Story の選択の結果を消す。effect で消すと、前の結果で 1 度描いてから描き直す
  const [shownStoryId, setShownStoryId] = useState(storyId);
  if (shownStoryId !== storyId) {
    setShownStoryId(storyId);
    setResult(undefined);
    setPicked(undefined);
  }

  /** 行の一覧から選ぶ。前のクリックの結果（候補、あいまい、当たらない）は、選んだ行のものではないので消す。 */
  const pickRow = (name: string): void => {
    setResult(undefined);
    setPicked(name);
  };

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

  useEffect(() => {
    emit(PANEL_EVENTS.mode, modeMessage(storyId, selecting, screenKind, elements));
  }, [emit, storyId, selecting, screenKind, elements]);

  if (load.kind === "loading") return <p style={styles.note}>panel.json を読んでいる。</p>;
  if (load.kind === "error") return <p style={styles.note}>panel.json を読めない: {load.detail}</p>;
  if (screens?.screenId === undefined) return <p style={styles.note}>この Story には parameters.screens が無い。</p>;
  if (screen === undefined) return <p style={styles.note}>画面 {screens.screenId} が panel.json に無い。</p>;

  const stateId = screens.stateId ?? "";
  const byViewport = screen.snapshots[stateId] ?? {};
  const viewports = load.data.viewportOrder.filter((name) => byViewport[name] !== undefined);
  const shownViewport = viewport !== undefined && viewports.includes(viewport) ? viewport : viewports[0];
  const snapshot = shownViewport !== undefined ? byViewport[shownViewport] : undefined;
  const element = screen.elements.find((item) => item.name === picked);
  const state = screen.states.find((item) => item.id === stateId);

  return (
    <div style={styles.root} data-screens-panel="">
      <div style={styles.toolbar}>
        <span>
          {screen.title}（{screen.id}）・状態 {state?.label ?? stateId}（{stateId}）
        </span>
        <button type="button" aria-pressed={!selecting} onClick={() => setSelecting(false)}>
          操作
        </button>
        <button type="button" aria-pressed={selecting} onClick={() => setSelecting(true)}>
          選択
        </button>
        {viewports.map((name) => (
          <button key={name} type="button" aria-pressed={name === shownViewport} onClick={() => setViewport(name)}>
            {name}
          </button>
        ))}
      </div>
      <div style={styles.columns}>
        <SnapshotView base={load.base} snapshot={snapshot} selected={element?.name} stateId={stateId} />
        <div style={styles.detail}>
          {result?.kind === "candidates" ? (
            <section data-screens-panel-candidates="">
              <h3 style={styles.heading}>候補（1 つに決められない）</h3>
              <ul>
                {result.candidates.map((candidate) => (
                  <li key={candidate.name}>
                    <button type="button" data-screens-panel-candidate={candidate.name} onClick={() => pickCandidate(candidate)}>
                      {candidate.matches > 1 ? `${candidate.name}（見えている要素 ${String(candidate.matches)} 件）` : candidate.name}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {result?.kind === "none" ? <p style={styles.note}>押した要素は、この画面の構成要素の表のどの行にも当たらない。</p> : null}
          {result?.kind === "ambiguous" ? (
            <p style={styles.note} data-screens-panel-ambiguous={result.name}>
              {`${result.name} の探し方に、見えている要素が ${String(result.matches)} 件当たるので、行を選ばない。撮影もこの状態では止まる。表の要素 ID か、試作の data-element を直す。`}
            </p>
          ) : null}
          {element !== undefined ? <ElementView element={element} screen={screen} /> : null}
          {load.data.mode === "local" && screen.source !== undefined ? (
            <BehaviorEditor
              screen={{ id: screen.id, filePath: screen.filePath, source: screen.source }}
              element={element?.name}
              session={sessions[screen.id]}
              update={updateSession}
            />
          ) : null}
          <section>
            <h3 style={styles.heading}>構成要素</h3>
            <ul data-screens-panel-rows="">
              {screen.elements.map((item) => (
                <li key={item.name}>
                  <button type="button" aria-current={item.name === picked} onClick={() => pickRow(item.name)}>
                    {item.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function SnapshotView({ base, snapshot, selected, stateId }: { base: URL; snapshot: Snapshot | undefined; selected: string | undefined; stateId: string }): ReactElement {
  if (snapshot === undefined) return <p style={styles.note}>状態 {stateId} の画像が無い。</p>;
  const bounds = selected !== undefined ? snapshot.bounds[selected] : undefined;
  const { width, height } = snapshot.viewport;
  return (
    <div style={styles.image}>
      <img
        src={new URL(snapshot.imageSrc, base).href}
        alt={`状態 ${stateId} の画像（${snapshot.viewport.name}）`}
        style={{ width: "100%", display: "block" }}
      />
      {/* constraint: 撮影の画像は fullPage にせず画面の幅と高さで撮るので、座標を画面の大きさに対する割合で置く */}
      {bounds !== undefined ? (
        <div
          data-screens-panel-box=""
          style={{
            position: "absolute",
            left: `${String((bounds[0] / width) * PERCENT)}%`,
            top: `${String((bounds[1] / height) * PERCENT)}%`,
            width: `${String((bounds[2] / width) * PERCENT)}%`,
            height: `${String((bounds[3] / height) * PERCENT)}%`,
            outline: `2px solid ${BOX_COLOR}`,
            pointerEvents: "none",
          }}
        />
      ) : null}
    </div>
  );
}

function ElementView({ element, screen }: { element: PanelElement; screen: PanelScreen }): ReactElement {
  const source = screen.source?.elements[element.name];
  return (
    <section data-screens-panel-element={element.name}>
      <h3 style={styles.heading}>{element.name}</h3>
      <dl style={styles.list}>
        <dt>種別</dt>
        <dd>{element.kind}</dd>
        <dt>要素 ID</dt>
        <dd>{element.testid ?? "（無し）"}</dd>
        <Lines label="概要" lines={element.overview} />
        <Lines label="表示" lines={element.visibilityConditions} />
        <Lines label="活性" lines={element.enabledConditions} />
        <Lines label="入力" lines={element.inputConditions} />
        <Lines label="操作" lines={element.operations.flatMap((operation) => [operation.trigger, ...operation.actions.map((action) => `→ ${describeAction(action)}`)])} />
        {source !== undefined ? (
          <>
            <dt>原典</dt>
            <dd data-screens-panel-source="">
              {screen.filePath}:{source.row}
              {source.detail !== undefined ? `（詳細 ${String(source.detail)} 行）` : ""}
            </dd>
          </>
        ) : null}
      </dl>
    </section>
  );
}

function Lines({ label, lines }: { label: string; lines: readonly string[] }): ReactElement | null {
  if (lines.length === 0) return null;
  return (
    <>
      <dt>{label}</dt>
      {lines.map((line) => (
        <dd key={line}>{line}</dd>
      ))}
    </>
  );
}

function describeAction(action: ActionStep): string {
  switch (action.type) {
    case "api":
      return `API ${action.api.rawRef}`;
    case "transition":
      return `画面 ${action.transition.targetScreenId}${action.transition.targetStateId !== undefined ? ` の状態 ${action.transition.targetStateId}` : ""} へ移る`;
    case "open-dialog":
      return `ダイアログ ${action.dialog.dialogId} を開く`;
    case "close-dialog":
      return "ダイアログを閉じる";
    case "go-back":
      return "前の画面へ戻る";
    case "set-state":
      return `状態 ${action.stateChange.stateId} にする`;
    case "note":
      return action.text;
  }
}

function modeMessage(storyId: string, selecting: boolean, screenKind: ModeMessage["screenKind"], elements: ModeMessage["elements"]): ModeMessage {
  return { storyId, selecting, screenKind, elements };
}

const isPanelData = (value: unknown): value is PanelData =>
  typeof value === "object" &&
  value !== null &&
  "screens" in value &&
  Array.isArray(value.screens) &&
  "viewportOrder" in value &&
  Array.isArray(value.viewportOrder);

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

const styles = {
  root: { padding: 12, fontSize: 13, lineHeight: 1.6 },
  toolbar: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 },
  columns: { display: "flex", gap: 16, alignItems: "flex-start" },
  image: { position: "relative", flex: "0 0 45%" },
  detail: { flex: "1 1 auto", minWidth: 0 },
  heading: { fontSize: 14, margin: "8px 0 4px" },
  list: { margin: 0 },
  note: { padding: 12 },
} as const;
