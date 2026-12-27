/**
 * 仕様パネルの詳細の雛形。選んだ構成要素の仕様を出し、状態と移る先の画面は名前のリンクにする。
 */
// constraint: Storybook の manager の束は JSX を React.createElement に変えるので、React を名前で読み込む
import React, { type ReactElement } from "react";
import { labelOf, splitInline, statesShowing, withOccurrenceKeys, type ActionStep, type PanelElement, type PanelScreen } from "./panel-model.mts";

/** 画面の中の状態か、別の画面へ出す表示を切り替える関数。`element` を渡すと、その要素が写っている viewport も選ぶ。 */
export type Navigate = (screenId: string, stateId: string | undefined, element?: string) => void;

type Props = {
  element: PanelElement;
  screen: PanelScreen;
  screens: readonly PanelScreen[];
  /** 出している画像に写っているか。画像が無いときは `undefined`。 */
  shown: boolean | undefined;
  stateId: string;
  navigate: Navigate;
};

/**
 * 1 つの構成要素の仕様。
 *
 * @param props - 構成要素、画面、panel.json の全ての画面、画像に写っているか、今の状態と、表示の切り替え
 * @returns 詳細
 * @example
 * <ElementView element={element} screen={screen} screens={data.screens} shown stateId="form" navigate={navigate} />
 */
export function ElementView({ element, screen, screens, shown, stateId, navigate }: Props): ReactElement {
  const source = screen.source?.elements[element.name];
  const others = statesShowing(screen, element.name).filter((state) => state.id !== stateId);
  return (
    <section className="sp-detail" data-screens-panel-element={element.name}>
      <h3>
        <span className="sp-num">{element.number}</span> {element.name}
      </h3>
      <p className="sp-meta">
        <span>種別 {element.kind}</span>
        {element.parent === undefined ? null : <span>親 {labelOf(screen, element.parent)}</span>}
        {element.component === undefined ? null : <span>コンポーネント {element.component}</span>}
        <span>要素 ID {element.testid === undefined ? "（無し）" : <code>{element.testid}</code>}</span>
      </p>
      {shown === false ? (
        <div className="sp-warning" data-screens-panel-off="">
          この状態の画像には写っていない。
          {others.map((state) => (
            <button key={state.id} type="button" className="sp-btn" onClick={() => navigate(screen.id, state.id, element.name)}>
              状態「{state.label}」で見る
            </button>
          ))}
        </div>
      ) : null}
      <Paragraphs label="概要" lines={element.overview} />
      <Paragraphs label="値のソース" lines={element.valueSources ?? []} />
      <Items label="表示" lines={element.visibilityConditions} />
      <Items label="活性" lines={element.enabledConditions} />
      <Items label="入力" lines={element.inputConditions} />
      {element.operations.length === 0 ? null : (
        <>
          <h4>操作</h4>
          <ul>
            {withOccurrenceKeys(element.operations, (operation) => operation.trigger).map(({ item, key }) => (
              <li key={key}>
                <Inline text={item.trigger} />
                {withOccurrenceKeys(item.actions, (action) => JSON.stringify(action)).map((action) => (
                  <span key={action.key} className="sp-go">
                    → <ActionView action={action.item} screen={screen} screens={screens} navigate={navigate} />
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      {source === undefined ? null : (
        <>
          <h4>原典</h4>
          <p data-screens-panel-source="">
            {screen.filePath}:{source.row}
            {source.detail === undefined ? "" : `（詳細 ${String(source.detail)} 行）`}
          </p>
        </>
      )}
    </section>
  );
}

function Inline({ text }: { text: string }): ReactElement {
  return <>{splitInline(text).map((part) => (part.kind === "code" ? <code key={part.start}>{part.text}</code> : <span key={part.start}>{part.text}</span>))}</>;
}

function Paragraphs({ label, lines }: { label: string; lines: readonly string[] }): ReactElement | null {
  if (lines.length === 0) return null;
  return (
    <>
      <h4>{label}</h4>
      {withOccurrenceKeys(lines, (line) => line).map(({ item, key }) => (
        <p key={key}>
          <Inline text={item} />
        </p>
      ))}
    </>
  );
}

function Items({ label, lines }: { label: string; lines: readonly string[] }): ReactElement | null {
  if (lines.length === 0) return null;
  return (
    <>
      <h4>{label}</h4>
      <ul>
        {withOccurrenceKeys(lines, (line) => line).map(({ item, key }) => (
          <li key={key}>
            <Inline text={item} />
          </li>
        ))}
      </ul>
    </>
  );
}

type ActionProps = { action: ActionStep; screen: PanelScreen; screens: readonly PanelScreen[]; navigate: Navigate };

function ActionView({ action, screen, screens, navigate }: ActionProps): ReactElement {
  switch (action.type) {
    case "api":
      return (
        <>
          API <code>{action.api.rawRef}</code>
        </>
      );
    case "transition":
      return (
        <>
          画面 <ScreenLink id={action.transition.targetScreenId} stateId={action.transition.targetStateId} screens={screens} navigate={navigate} /> へ移る
        </>
      );
    case "open-dialog":
      return (
        <>
          ダイアログ <ScreenLink id={action.dialog.dialogId} stateId={undefined} screens={screens} navigate={navigate} /> を開く
        </>
      );
    case "close-dialog":
      return <>ダイアログを閉じる</>;
    case "go-back":
      return <>前の画面へ戻る</>;
    case "set-state": {
      const { stateId } = action.stateChange;
      const state = screen.states.find((item) => item.id === stateId);
      if (state === undefined) return <>状態 {stateId} にする</>;
      return (
        <>
          状態
          <button type="button" className="sp-link" onClick={() => navigate(screen.id, stateId)}>
            「{state.label}」
          </button>
          にする
        </>
      );
    }
    case "note":
      return <Inline text={action.text} />;
  }
}

/** 移る先の画面の名前。panel.json に仕様がある画面はリンクにし、無ければ ID をそのまま出す。 */
function ScreenLink({ id, stateId, screens, navigate }: { id: string; stateId: string | undefined; screens: readonly PanelScreen[]; navigate: Navigate }): ReactElement {
  const target = screens.find((item) => item.id === id);
  if (target === undefined) return <>{id}</>;
  const state = target.states.find((item) => item.id === stateId);
  return (
    <>
      <button type="button" className="sp-link" onClick={() => navigate(target.id, stateId)}>
        「{target.title}」
      </button>
      {stateId === undefined ? null : `（状態 ${state?.label ?? stateId}）`}
    </>
  );
}
