/**
 * 仕様パネルの手元用の編集の欄の雛形。原典の Markdown を選び、構成要素の振る舞いの文を追加、編集、削除する変更案を作り、保存する。
 *
 * manager.tsx が、local の panel.json（画面に `source` がある）のときだけ描く。共有用では描かず、ファイルの API も呼ばない。
 * 利用者のリポジトリへ manager.tsx、edit-behaviors.mts、local-file.mts と一緒に写す。
 *
 * - 変更案は画面ごとに manager.tsx が持つ。保存に失敗しても、競合しても消さない。
 * - File System Access API があれば選んだファイルへ保存する。無いブラウザーでは、変更後の Markdown をコピーしてエディターで保存する。
 * - パネルのデータを作った後にファイルが変わっていても、ファイルの今の内容で編集させ、画像と表示が古いことと作り直しを案内する。
 */
// constraint: Storybook の manager の束は JSX を React.createElement に変えるので、React を名前で読み込む
import React, { useRef, useState, type ChangeEvent, type ReactElement } from "react";
import { EDITABLE_ASPECTS, applyEdits, listSentences, validateSentence, type BehaviorEdit, type EditableAspect, type EditableSentence } from "./edit-behaviors.mts";
import {
  diffLines,
  findOpenFilePicker,
  fromFileHandle,
  fromInputFile,
  loadMarkdown,
  saveEdits,
  settleReload,
  settleSave,
  type EditorSession,
  type LoadedMarkdown,
  type MarkdownFile,
  type Notice,
} from "./local-file.mts";
import { withOccurrenceKeys } from "./panel-model.mts";

/** 編集の状態を変える関数。前の状態から次の状態を作る。 */
export type UpdateSession = (next: (previous: EditorSession | undefined) => EditorSession | undefined) => void;

/** 画面の、編集の欄が使う部分。 */
export type EditorScreen = { id: string; filePath: string; source: { sha256: string } };

type Props = {
  screen: EditorScreen;
  element: string | undefined;
  session: EditorSession | undefined;
  update: UpdateSession;
};

const MARKDOWN_TYPES = [{ description: "画面仕様の Markdown", accept: { "text/markdown": [".md"] } }];

/**
 * 手元用の編集の欄。ファイルを選ぶ前は、選ぶボタンだけを出す。
 *
 * @param props - 画面、選んでいる構成要素、画面の編集の状態と、それを変える関数
 * @returns 編集の欄
 * @example
 * <BehaviorEditor screen={screen} element={picked} session={sessions[screen.id]} update={update} />
 */
export function BehaviorEditor({ screen, element, session, update }: Props): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const busy = session?.saving === true;

  const open = async (file: MarkdownFile): Promise<void> => {
    const result = await loadMarkdown(file, { screenId: screen.id });
    if (result.kind === "error") {
      setLoadError(result.detail);
      return;
    }
    if (result.kind === "wrong-screen") {
      setLoadError(`選んだファイルの id は ${result.found ?? "（無し）"} で、この画面の ${screen.id} ではない。${screen.filePath} を選ぶ`);
      return;
    }
    setLoadError(undefined);
    update((previous) => ({ file, loaded: result.loaded, edits: previous?.edits ?? [] }));
  };

  const choose = async (): Promise<void> => {
    // constraint: テストの作り物と、対応しないブラウザーへの切り替えを押したときに判定するため、読み込みの時に探さない
    const picker = findOpenFilePicker(window);
    if (picker === undefined) {
      input.current?.click();
      return;
    }
    try {
      const [handle] = await picker({ multiple: false, types: MARKDOWN_TYPES });
      if (handle !== undefined) await open(fromFileHandle(handle));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      // constraint: iframe に埋め込んだ Storybook などでは SecurityError になるので、読むだけの選び方へ切り替える
      input.current?.click();
    }
  };

  const chooseInput = (event: ChangeEvent<HTMLInputElement>): void => {
    const [file] = event.target.files ?? [];
    event.target.value = "";
    if (file !== undefined) void open(fromInputFile(file));
  };

  const save = async (request: EditorSession): Promise<void> => {
    update((previous) => (previous === undefined ? previous : { ...previous, saving: true }));
    const result = await saveEdits(request.file, request.loaded, request.edits).catch((error: unknown) => ({ kind: "error" as const, detail: `書けない: ${String(error)}` }));
    update((previous) => {
      const next = settleSave(previous, request, result);
      return next === undefined ? next : { ...next, saving: false };
    });
  };

  return (
    <section data-screens-panel-editor="" className="spe-root">
      <style>{EDITOR_CSS}</style>
      <header className="spe-head">
        <h3 className="spe-title">振る舞いの文の編集</h3>
        <div className="spe-file">
          {session === undefined ? null : <code className="spe-code">{session.file.name}</code>}
          <button type="button" className={session === undefined ? "spe-btn spe-btn--primary" : "spe-btn"} disabled={busy} onClick={() => void choose()}>
            {session === undefined ? "ファイルを選ぶ" : "ファイルを開き直す"}
          </button>
          {session === undefined ? null : (
            <span className="spe-hint spe-file-note" data-screens-panel-reopen-note="">
              開き直しても変更案は残る。
            </span>
          )}
        </div>
      </header>
      <input ref={input} type="file" accept=".md,text/markdown" hidden data-screens-panel-file-input="" onChange={chooseInput} />
      {session === undefined ? <p className="spe-body spe-muted">{`${screen.filePath} を選ぶ。`}</p> : null}
      {loadError !== undefined ? (
        <p className="spe-alert spe-alert--danger" data-screens-panel-load-error="">
          {loadError}
        </p>
      ) : null}
      {session !== undefined ? <SessionView screen={screen} element={element} session={session} update={update} busy={busy} save={save} /> : null}
    </section>
  );
}

function SessionView({
  screen,
  element,
  session,
  update,
  busy,
  save,
}: Props & { session: EditorSession; busy: boolean; save: (session: EditorSession) => Promise<void> }): ReactElement {
  const proposal = applyEdits(session.loaded.text, session.edits);
  const text = proposal.kind === "ok" ? proposal.markdown : session.loaded.text;
  const addEdit = (edit: BehaviorEdit): string | undefined => {
    const checked = applyEdits(text, [edit]);
    if (checked.kind === "error") return checked.detail;
    update((previous) => (previous === undefined ? previous : { ...previous, edits: [...previous.edits, edit], notice: undefined }));
    return undefined;
  };
  const dropEdit = (index: number): void => {
    update((previous) => (previous === undefined ? previous : { ...previous, edits: previous.edits.filter((_, at) => at !== index), notice: undefined }));
  };
  const writable = session.file.openWriter !== undefined;

  return (
    // constraint: 保存の間に変更案とファイルを変えると、保存の結果を結び付ける先がずれるので、保存の間は欄の操作を止める
    <fieldset disabled={busy} className="spe-fieldset">
      {session.loaded.sha256 !== screen.source.sha256 ? (
        <p className="spe-alert spe-alert--warn" data-screens-panel-stale="">
          panel.json を作った後に、このファイルは変わっている。画像と上の仕様の表示は古い。編集はファイルの今の内容に当てる。保存した後は build-screen-spec.mts --panel local で作り直す。
        </p>
      ) : null}
      {proposal.kind === "error" ? (
        <p className="spe-alert spe-alert--danger" data-screens-panel-proposal-error="">
          変更案をファイルの今の内容に当てられない: {proposal.detail}。当てられない変更案を取り下げる。
        </p>
      ) : null}
      <div className="spe-body">
        {element !== undefined ? <SentenceList markdown={text} element={element} addEdit={addEdit} /> : <p className="spe-muted">構成要素を選ぶと、振る舞いの文を編集できる。</p>}
      </div>
      {session.edits.length > 0 ? (
        <div className="spe-body spe-divided" data-screens-panel-edits="">
          <h4 className="spe-section-title">変更案（{String(session.edits.length)} 件）</h4>
          <ol className="spe-edits">
            {session.edits.map((edit, index) => (
              // constraint: 同じ文に同じ編集を 2 度当てることがあるので、並びの番号も鍵に使う
              <li key={`${String(index)}-${describeEdit(edit)}`} className={`spe-edit spe-edit--${edit.kind}`}>
                <span className="spe-text">{describeEdit(edit)}</span>
                <button type="button" className="spe-btn" onClick={() => dropEdit(index)}>
                  取り下げる
                </button>
              </li>
            ))}
          </ol>
          <Diff before={session.loaded.text} after={text} label="変更案の差" />
          {writable ? (
            <div className="spe-actions">
              <button type="button" className="spe-btn spe-btn--primary" disabled={busy || proposal.kind === "error"} data-screens-panel-save="" onClick={() => void save(session)}>
                {busy ? "保存している" : session.notice?.kind === "error" ? "もう一度保存する" : "保存する"}
              </button>
            </div>
          ) : (
            <CopyView markdown={text} fileName={session.file.name} update={update} />
          )}
        </div>
      ) : null}
      {session.conflict !== undefined ? <ConflictView screenId={screen.id} session={session} conflict={session.conflict} update={update} /> : null}
      {session.notice !== undefined ? (
        <p className={`spe-alert ${session.notice.kind === "error" ? "spe-alert--danger" : "spe-alert--ok"}`} data-screens-panel-notice={session.notice.kind}>
          {session.notice.text}
        </p>
      ) : null}
    </fieldset>
  );
}

function SentenceList({ markdown, element, addEdit }: { markdown: string; element: string; addEdit: (edit: BehaviorEdit) => string | undefined }): ReactElement {
  const sentences = listSentences(markdown, element);
  if (sentences === undefined) {
    return (
      <p className="spe-muted" data-screens-panel-no-detail="">
        {`### ${element} の詳細の節が無いので、パネルでは文を足せない。節はエディターで足す。`}
      </p>
    );
  }
  return (
    <div data-screens-panel-sentences={element}>
      <h4 className="spe-section-title">{element}</h4>
      {EDITABLE_ASPECTS.map((aspect) => {
        const inAspect = sentences.filter((sentence) => sentence.aspect === aspect);
        return (
          <div key={aspect} className="spe-aspect">
            <h5 className="spe-subhead">{aspect}</h5>
            <ul className="spe-sentences">
              {inAspect.map((sentence) => (
                <SentenceRow key={`${String(sentence.line)}-${sentence.text}`} element={element} sentence={sentence} addEdit={addEdit} />
              ))}
            </ul>
          </div>
        );
      })}
      <AddForm element={element} addEdit={addEdit} />
    </div>
  );
}

function SentenceRow({ element, sentence, addEdit }: { element: string; sentence: EditableSentence; addEdit: (edit: BehaviorEdit) => string | undefined }): ReactElement {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const base = { element, aspect: sentence.aspect, from: sentence.text };

  const commit = (): void => {
    if (draft === undefined) return;
    const invalid = validateSentence(draft) ?? addEdit({ kind: "replace", ...base, text: draft });
    setProblem(invalid);
    if (invalid === undefined) setDraft(undefined);
  };
  const remove = (): void => {
    setProblem(addEdit({ kind: "remove", ...base }));
  };

  return (
    <li data-screens-panel-sentence={sentence.text} className={draft === undefined ? "spe-item" : "spe-item is-editing"}>
      {draft === undefined ? (
        <>
          <div className="spe-row">
            <span className="spe-text">
              {sentence.text}
              {sentence.marker.length > 0 ? <span className="spe-marker">{sentence.marker}</span> : null}
            </span>
            <span className="spe-buttons">
              <button type="button" className="spe-btn" onClick={() => setDraft(sentence.text)}>
                編集
              </button>
              {sentence.hasChildren || sentence.hasComment ? null : (
                <button type="button" className="spe-btn spe-btn--danger" onClick={remove}>
                  削除
                </button>
              )}
            </span>
          </div>
          {sentence.hasChildren ? (
            <p className="spe-hint">子要素（API: の分岐など）があるので、削除するときはエディターで削除する。</p>
          ) : sentence.hasComment ? (
            <p className="spe-hint">この文か、その下の行に HTML コメントがあるので、削除するときはエディターで削除する。</p>
          ) : null}
        </>
      ) : (
        <>
          <input aria-label={`${sentence.text} を編集`} value={draft} className="spe-input" onChange={(event) => setDraft(event.target.value)} />
          {sentence.marker.length > 0 ? (
            <p className="spe-hint" data-screens-panel-marker-hint="">
              この文にはテストの印{sentence.marker.trim()}がある。印は残すので、テストの名前も同じ文に直す。直すまで check-screens が失敗する。
            </p>
          ) : null}
          <div className="spe-actions">
            <button type="button" className="spe-btn" onClick={() => setDraft(undefined)}>
              やめる
            </button>
            <button type="button" className="spe-btn spe-btn--primary" onClick={commit}>
              変更案にする
            </button>
          </div>
        </>
      )}
      {problem !== undefined ? <p className="spe-error">{problem}</p> : null}
    </li>
  );
}

function AddForm({ element, addEdit }: { element: string; addEdit: (edit: BehaviorEdit) => string | undefined }): ReactElement {
  const [aspect, setAspect] = useState<EditableAspect>("表示");
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const add = (): void => {
    const invalid = validateSentence(draft) ?? addEdit({ kind: "add", element, aspect, text: draft });
    setProblem(invalid);
    if (invalid === undefined) setDraft("");
  };
  return (
    <div data-screens-panel-add="" className="spe-add">
      <div className="spe-add-row">
        <select aria-label="足す見出し" value={aspect} className="spe-select" onChange={(event) => setAspect(toAspect(event.target.value))}>
          {EDITABLE_ASPECTS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <input aria-label="足す文" placeholder="〜のとき、〜する。" value={draft} className="spe-input" onChange={(event) => setDraft(event.target.value)} />
        <button type="button" className="spe-btn" onClick={add}>
          文を足す
        </button>
      </div>
      {problem !== undefined ? <p className="spe-error">{problem}</p> : null}
    </div>
  );
}

function CopyView({ markdown, fileName, update }: { markdown: string; fileName: string; update: UpdateSession }): ReactElement {
  const copy = async (): Promise<void> => {
    let notice: Notice;
    try {
      await navigator.clipboard.writeText(markdown);
      notice = { kind: "copied", text: `変更後の Markdown をコピーした。エディターで ${fileName} に貼り付けて保存する。` };
    } catch {
      notice = { kind: "error", text: "コピーできない。下の欄から選んでコピーする。" };
    }
    update((previous) => (previous === undefined ? previous : { ...previous, notice }));
  };
  return (
    <div data-screens-panel-copy="">
      <p className="spe-hint">このブラウザーでは、選んだファイルに書けない。変更後の Markdown をコピーし、エディターで保存する。</p>
      <textarea readOnly value={markdown} rows={8} className="spe-textarea" aria-label="変更後の Markdown" />
      <div className="spe-actions">
        <button type="button" className="spe-btn spe-btn--primary" onClick={() => void copy()}>
          変更後の Markdown をコピーする
        </button>
      </div>
    </div>
  );
}

function ConflictView({ screenId, session, conflict, update }: { screenId: string; session: EditorSession; conflict: LoadedMarkdown; update: UpdateSession }): ReactElement {
  const [reading, setReading] = useState(false);
  // constraint: 競合を見せた後にもファイルは変わりうるので、押した時点でファイルを読み直し、画面 ID を照らしてから当て直す
  const reapply = async (): Promise<void> => {
    setReading(true);
    const result = await loadMarkdown(session.file, { screenId });
    setReading(false);
    update((previous) => settleReload(previous, session.file, result, screenId));
  };
  return (
    <div data-screens-panel-conflict="" className="spe-body spe-conflict">
      <Diff before={session.loaded.text} after={conflict.text} label="読んだときからの、ファイルの今の内容の差" />
      <div className="spe-actions">
        <button type="button" className="spe-btn spe-btn--primary" disabled={reading} onClick={() => void reapply()}>
          今の内容を読み直し、変更案を当て直す
        </button>
      </div>
    </div>
  );
}

function Diff({ before, after, label }: { before: string; after: string; label: string }): ReactElement {
  const changed = diffLines(before, after).filter((line) => line.kind !== "same");
  return (
    <figure className="spe-figure">
      <figcaption className="spe-subhead">{label}</figcaption>
      <pre className="spe-diff" data-screens-panel-diff="">
        {changed.length === 0
          ? "（差は無い）"
          : // constraint: 同じ文字の行が差に何度も出るので、種類と文字に、それまでに出た回数を足して鍵にする
            withOccurrenceKeys(changed, (line) => `${line.kind}:${line.text}`).map(({ item: line, key }) => (
              <span key={key} className={line.kind === "added" ? "spe-diff-added" : "spe-diff-removed"}>
                {`${line.kind === "added" ? "+" : "-"} ${line.text}`}
              </span>
            ))}
      </pre>
    </figure>
  );
}

function describeEdit(edit: BehaviorEdit): string {
  switch (edit.kind) {
    case "add":
      return `${edit.element} の ${edit.aspect} に「${edit.text}」を足す`;
    case "replace":
      return `${edit.element} の ${edit.aspect} の「${edit.from}」を「${edit.text}」に編集する`;
    case "remove":
      return `${edit.element} の ${edit.aspect} の「${edit.from}」を削除する`;
  }
}

function toAspect(value: string): EditableAspect {
  return EDITABLE_ASPECTS.find((aspect) => aspect === value) ?? "表示";
}

/**
 * 編集の欄の見た目。色はパネルの CSS の変数（panel-style.mts の `panelCss`）を使い、明暗と使う側の色に合わせる。
 * クラスは spe- で始め、Storybook の manager のほかの要素に当てない。
 */
const EDITOR_CSS = `
.spe-root { margin-top: 8px; border-top: 1px solid var(--sp-border); background: var(--sp-surface); color: var(--sp-text); font-size: 13px; line-height: 1.5; }
.spe-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-bottom: 1px solid var(--sp-border); }
.spe-title { margin: 0; font-size: 13px; font-weight: 700; }
.spe-file { display: flex; align-items: center; gap: 8px; min-width: 0; }
.spe-code { font-family: "Noto Sans Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11px; background: var(--sp-subtle); border: 1px solid var(--sp-border); border-radius: 4px; padding: 1px 5px; overflow-wrap: anywhere; }
.spe-fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
.spe-body { margin: 0; padding: 12px 16px 16px; }
.spe-divided { border-top: 1px solid var(--sp-border); }
.spe-muted { margin: 0; color: var(--sp-muted); font-size: 12px; }
.spe-section-title { margin: 0 0 8px; font-size: 13px; font-weight: 700; }
.spe-aspect + .spe-aspect { margin-top: 10px; }
.spe-subhead { margin: 0 0 4px; font-size: 11px; font-weight: 700; color: var(--sp-muted); }
.spe-sentences, .spe-edits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.spe-item { border: 1px solid var(--sp-border); border-radius: 8px; padding: 8px 12px; background: var(--sp-surface); transition: border-color 0.15s ease, background 0.15s ease; }
.spe-item:hover { border-color: var(--sp-field); }
.spe-item.is-editing { border-color: var(--sp-primary); background: var(--sp-primary-surface); }
.spe-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.spe-text { font-size: 12px; line-height: 1.65; min-width: 0; overflow-wrap: anywhere; }
.spe-marker { color: var(--sp-muted); }
.spe-buttons { display: inline-flex; gap: 6px; flex-shrink: 0; }
.spe-hint { margin: 4px 0 0; font-size: 11px; line-height: 1.6; color: var(--sp-muted); }
.spe-file-note { margin: 0; }
.spe-error { margin: 6px 0 0; font-size: 12px; color: var(--sp-warn); }
.spe-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.spe-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 30px; padding: 3px 10px; border: 1px solid var(--sp-field); border-radius: 6px; background: var(--sp-surface); color: var(--sp-text); font: inherit; font-size: 12px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease; }
.spe-btn:hover { background: var(--sp-subtle); border-color: var(--sp-text); }
.spe-btn--primary { background: var(--sp-primary); border-color: var(--sp-primary); color: var(--sp-on-primary); }
.spe-btn--primary:hover { background: var(--sp-primary); border-color: var(--sp-primary); filter: brightness(1.1); }
.spe-btn--danger { color: var(--sp-warn); border-color: var(--sp-warn); }
.spe-btn--danger:hover { background: var(--sp-warn-surface); border-color: var(--sp-warn); }
.spe-btn:disabled, .spe-btn:disabled:hover { background: var(--sp-subtle); border-color: var(--sp-border); color: var(--sp-muted); cursor: not-allowed; }
.spe-root :focus-visible { outline: 2px solid var(--sp-focus); outline-offset: 2px; box-shadow: 0 0 0 4px var(--sp-primary-surface); }
.spe-input, .spe-select { height: 32px; padding: 0 10px; border: 1px solid var(--sp-field); border-radius: 6px; background: var(--sp-surface); color: var(--sp-text); font: inherit; font-size: 13px; }
.spe-input { width: 100%; min-width: 0; }
.spe-input::placeholder { color: var(--sp-muted); }
.spe-add { margin-top: 12px; padding: 10px 12px; border: 1px dashed var(--sp-border); border-radius: 8px; background: var(--sp-subtle); }
.spe-add-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.spe-add-row .spe-input { flex: 1 1 12em; }
.spe-edit { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 8px 12px; border: 1px solid var(--sp-border); border-left-width: 4px; border-radius: 8px; }
.spe-edit--add { border-left-color: var(--sp-primary); }
.spe-edit--replace { border-left-color: var(--sp-field); }
.spe-edit--remove { border-left-color: var(--sp-warn); }
.spe-figure { margin: 12px 0 0; }
.spe-diff { margin: 0; padding: 8px 0; border: 1px solid var(--sp-border); border-radius: 4px; background: var(--sp-subtle); font-family: "Noto Sans Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.spe-diff > span { display: block; padding: 0 10px; }
.spe-diff-added { background: var(--sp-primary-surface); color: var(--sp-text); }
.spe-diff-removed { background: var(--sp-warn-surface); color: var(--sp-warn); }
.spe-textarea { width: 100%; margin-top: 8px; padding: 8px 10px; border: 1px solid var(--sp-field); border-radius: 6px; font-family: "Noto Sans Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; }
.spe-alert { margin: 12px 16px; padding: 8px 12px; border: 1px solid; border-radius: 8px; font-size: 12px; line-height: 1.6; }
.spe-alert--warn { color: var(--sp-warn); background: var(--sp-warn-surface); border-color: var(--sp-warn); }
.spe-alert--danger { color: var(--sp-warn); background: var(--sp-warn-surface); border-color: var(--sp-warn); }
.spe-alert--ok { color: var(--sp-text); background: var(--sp-primary-surface); border-color: var(--sp-primary); }
.spe-conflict { border-top: 1px solid var(--sp-warn); background: var(--sp-warn-surface); }
@media (prefers-reduced-motion: reduce) { .spe-root * { transition: none; } }
`;
