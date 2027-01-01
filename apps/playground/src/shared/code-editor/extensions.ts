import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  closeCompletion,
  completionKeymap,
  completionStatus,
} from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { EditorState, type Extension, Prec } from "@codemirror/state";
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  tooltips,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { isAcceptedKey, shortcutKey } from "../lib/shortcuts.logic";
import { barOverlap } from "./bar-overlap";
import { keepCursorVisible } from "./keep-cursor-visible";
import { createSearchPanel } from "./search-panel";
import { overlapsArea } from "./visible-area.logic";
import { WRAP_MEDIA } from "./wrap-query";
import { indentationMarkers } from "@replit/codemirror-indentation-markers";

/**
 * 色は packages/ui のセマンティックトークンを読み、ライトとダークをトークンの側で切り替える (packages/ui/adr/code-colors-from-tokens.md)。
 * 背景はペインの面（surface-pane）にし、ペインと同じ色にする（apps/playground/adr/flush-panes.md）。
 * アクティブ行はペインの面の上の hover の面（surface-pane-subtle）、選択の範囲は状態の薄い面（primary-surface）にする (packages/ui/DesignDoc.md のコードの色)。
 * 補完の一覧は、トークンの文書の「重なり」の組にする。CodeMirror の既定の色を残すと、ダークで読めない。
 */
const theme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--app-color-surface-pane)",
    color: "var(--app-color-code-text)",
    fontSize: "var(--app-text-code-compact-size)",
  },
  ".cm-scroller": {
    fontFamily: "var(--app-text-font-mono)",
    lineHeight: "var(--app-text-code-compact-line-height)",
  },
  // constraint: CodeMirror は本文の white-space を読んで行の高さの測り方を替える。値は CodeMirror の lineWrapping と同じにする
  [WRAP_MEDIA]: {
    ".cm-content": {
      whiteSpace: "break-spaces",
      wordBreak: "break-word",
      overflowWrap: "anywhere",
      flexShrink: 1,
    },
  },
  ".cm-gutters": {
    backgroundColor: "var(--app-color-surface-pane)",
    color: "var(--app-color-code-comment)",
    border: "none",
  },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 8px 0 12px" },
  "&.cm-focused": { outline: "none" },
  // 選択があるときは、アクティブ行のハイライトを消す。ハイライトは選択の層より上に描かれ、選択の範囲を隠すため
  ".cm-activeLine": { backgroundColor: "var(--app-color-surface-pane-subtle)" },
  "&:has(.cm-selectionBackground) .cm-activeLine": { backgroundColor: "transparent" },
  ".cm-activeLineGutter": { backgroundColor: "var(--app-color-surface-pane-subtle)" },
  ".cm-specialChar": { color: "var(--app-color-danger)" },
  ".cm-dropCursor": { borderLeftColor: "var(--app-color-code-text)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    { backgroundColor: "var(--app-color-primary-surface)" },
  ".cm-tooltip": {
    backgroundColor: "var(--app-color-surface-raised)",
    color: "var(--app-color-text)",
    border: "1px solid var(--app-color-border-field)",
    borderRadius: "var(--app-radius-control)",
    boxShadow: "var(--app-shadow-raised)",
  },
  // 補完と検索の base theme は、クラスを 1 つ多く重ねたセレクタで書かれている。同じ重ね方にして上書きする
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: "var(--app-text-font-mono)",
    maxHeight: "264px",
  },
  // constraint: info-surface と diff-change-surface は同じ色なので、変更した行の上の一致は面の色だけでは見分けられない
  ".cm-searchMatch": {
    backgroundColor: "var(--app-color-info-surface)",
    textDecorationLine: "underline",
    textDecorationColor: "var(--app-color-info)",
    textDecorationThickness: "2px",
    textUnderlineOffset: "2px",
  },
  ".cm-searchMatch-selected": { outline: "2px solid var(--app-color-primary)" },
  // constraint: CodeMirror の既定の z-index（300）のままだと、ペインの包みの輪（z-10）と ? の説明（z-20）を覆う。行（.cm-scroller、z-index 0）よりは上に置く
  ".cm-panels": {
    zIndex: 1,
    backgroundColor: "var(--app-color-surface)",
    color: "var(--app-color-text)",
    fontFamily: "var(--app-text-font-playground)",
  },
  ".cm-panels-top": { borderBottom: "1px solid var(--app-color-border)" },
  ".cm-panel.cm-search": { padding: "8px", fontSize: "var(--app-text-body-dense-size)" },
  ".cm-panel.cm-search input, .cm-panel.cm-search button": { margin: 0 },
  ".cm-search-row": { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" },
  ".cm-search-row + .cm-search-row": { marginTop: "8px" },
  ".cm-search-row .cm-textfield": { flex: "1 1 8rem", minWidth: 0 },
  // 押された状態は、面の色に下罫を重ね、色だけで伝えない
  ".cm-button[aria-pressed=true]": {
    backgroundColor: "var(--app-color-primary-surface)",
    color: "var(--app-color-text)",
    boxShadow: "inset 0 -2px 0 var(--app-color-primary)",
  },
  // 入力欄は、packages/ui の TextField の boxed と同じ、薄い面と下罫にする
  ".cm-textfield": {
    minHeight: "44px",
    margin: 0,
    padding: "0 8px",
    fontSize: "inherit",
    fontFamily: "var(--app-text-font-mono)",
    color: "var(--app-color-text)",
    backgroundColor: "var(--app-color-surface-subtle)",
    border: "none",
    borderBottom: "1px solid var(--app-color-border-field)",
    borderRadius: 0,
  },
  ".cm-button": {
    minHeight: "44px",
    minWidth: "44px",
    margin: 0,
    padding: "0 12px",
    fontSize: "inherit",
    fontFamily: "inherit",
    color: "var(--app-color-primary)",
    backgroundColor: "var(--app-color-surface)",
    backgroundImage: "none",
    border: "1px solid var(--app-color-border-field)",
    borderRadius: "var(--app-radius-control)",
  },
  // constraint: 行へ移動のパネルは CodeMirror が組み、クラスを付けられない。検索パネルも同じクラスを使うので、共有の輪と同じ値を書く。packages/ui/src/tokens/focus.css の輪を変えたら、ここも直す
  ".cm-textfield::placeholder": { color: "var(--app-color-text-secondary)" },
  ".cm-textfield:focus-visible, .cm-button:focus-visible": {
    outline: "2px solid var(--app-color-focus)",
    outlineOffset: "2px",
  },
  ".cm-button:active": {
    backgroundImage: "none",
    backgroundColor: "var(--app-color-surface-subtle)",
  },
  // CodeMirror の既定は、閉じるボタンを右上に重ね、枠と余白を消す。ほかのボタンと同じ形に戻す
  ".cm-panel.cm-search [name=close]": {
    position: "static",
    minWidth: "44px",
    padding: "0 12px",
    color: "var(--app-color-text)",
    border: "1px solid var(--app-color-border-field)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    minHeight: "44px",
    lineHeight: "44px",
    padding: "0 12px",
  },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--app-color-primary-surface)",
    color: "var(--app-color-text)",
  },
  ".cm-cursor": { borderLeftColor: "var(--app-color-code-text)" },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--app-color-border-field)",
  },
});

const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--app-color-code-keyword)", fontWeight: "bold" },
  { tag: [tags.string, tags.special(tags.string)], color: "var(--app-color-code-string)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--app-color-code-number)" },
  { tag: tags.comment, color: "var(--app-color-code-comment)", fontStyle: "italic" },
  { tag: [tags.typeName, tags.standard(tags.name)], color: "var(--app-color-code-type)" },
  { tag: tags.function(tags.variableName), color: "var(--app-color-code-function)" },
]);

const guide = "var(--app-color-border)";

// constraint: CodeMirror が Esc の後に tab focus mode にする時間と同じにする
const TAB_FOCUS_MS = 2000;

// constraint: CodeMirror は、配置の前の一覧と、補完の位置が見える範囲の外にある一覧を、画面の外に置いて DOM に残す。DOM の有無ではなく矩形で見る
const isListOnScreen = (view: EditorView) => {
  const list = view.dom.querySelector(".cm-tooltip-autocomplete");
  if (!list) return false;
  const viewport = window.visualViewport;
  return overlapsArea(
    list.getBoundingClientRect(),
    viewport
      ? {
          left: viewport.offsetLeft,
          top: viewport.offsetTop,
          width: viewport.width,
          height: viewport.height,
        }
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight },
  );
};

// constraint: closeCompletion は候補を準備している間の Esc も受け取り、CodeMirror の tab focus mode に進ませない。一覧が画面に見えないときは、ここで両方を行う。一覧が出たまま次の候補を準備していると completionStatus は "pending" になるので、状態だけでは一覧が見えているかを判定できない
const leaveWhileHidden = (view: EditorView) => {
  if (completionStatus(view.state) === null) return false;
  if (isListOnScreen(view)) return false;
  closeCompletion(view);
  view.setTabFocusMode(TAB_FOCUS_MS);
  return true;
};

// 置換と行への移動の読み上げ、行へ移動のパネルの文言
const phrases = EditorState.phrases.of({
  "current match": "現在の一致",
  "on line": "行",
  "replaced match on line $": "$ 行目の一致を置換しました",
  "replaced $ matches": "$ 個の一致を置換しました",
  "Go to line": "行へ移動",
  go: "移動",
});

export type CodeEditorOptions = {
  /** 入力欄の読み上げる名前。 */
  label: string;
  /** 入力欄の操作の案内を書いた要素の id。読み上げで、入力欄に入ったときに伝える。 */
  describedBy?: string | undefined;
  /** Ctrl か ⌘ と Enter のキーで呼ぶ。 */
  onRun?: () => void;
};

/**
 * プレイグラウンドのツールのエディタに共通の、CodeMirror 6 の拡張。言語の拡張は、呼ぶ側が足す。
 * 行番号、アクティブ行のハイライト、インデントガイド、対応する括弧のハイライトを出し、折りたたみのガターは出さない。
 * Tab キーでインデントする。Esc の後 2 秒の間の Tab で、エディタの外へ移る（CodeMirror の tab focus mode）。
 * 補完の一覧が画面に見えるときの Esc は一覧を閉じるだけにする。補完が動いていて一覧が画面に見えない間の Esc は、補完を取り消し、同じ 2 秒を始める。
 * 検索と置換のパネルは、Ctrl か ⌘ と F で上端に出す。パネルは search-panel.ts が組む。
 * フォーカスの表示は持たない。呼ぶ側が、入力欄を囲む要素に `data-focus-ring="editor"` を付けるか、ペインの包みに `data-focus-ring="editor-inset"` を付けて ::after に内側の輪を引く。輪をキーの操作で入ったときだけ引くときは、`useEditorFocusOrigin` を使う。
 */
export function codeEditorExtensions({
  label,
  describedBy,
  onRun,
}: CodeEditorOptions): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    highlightSpecialChars(),
    search({ top: true, createPanel: createSearchPanel }),
    phrases,
    history(),
    drawSelection(),
    rectangularSelection(),
    crosshairCursor(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    keepCursorVisible,
    EditorView.scrollMargins.of((view) => ({ bottom: barOverlap(view) })),
    // constraint: 一覧はペインの中に重なるので、下の帯より下へは出さない。出すと帯の後ろに隠れる
    tooltips({
      tooltipSpace: (view) => {
        const { clientHeight, clientWidth } = view.dom.ownerDocument.documentElement;
        const covered = barOverlap(view);
        const bottom =
          covered > 0 ? view.scrollDOM.getBoundingClientRect().bottom - covered : clientHeight;
        return { top: 0, left: 0, right: clientWidth, bottom };
      },
    }),
    // constraint: autocompletion の Escape より先に受けるため、autocompletion より前に置く
    Prec.highest(keymap.of([{ key: "Escape", run: leaveWhileHidden }])),
    autocompletion({ icons: false }),
    indentationMarkers({
      colors: { light: guide, dark: guide, activeLight: guide, activeDark: guide },
    }),
    syntaxHighlighting(highlight),
    theme,
    EditorView.contentAttributes.of({
      "aria-label": label,
      // constraint: axe は contenteditable をフォーカスできる中身と数えないので、スクロール領域の違反にする
      tabindex: "0",
      ...(describedBy !== undefined && { "aria-describedby": describedBy }),
    }),
    ...(onRun
      ? [
          // 既定の keymap は Mod-Enter で空の行を足すので、それより先に受ける
          Prec.highest(
            keymap.of([
              {
                any: (_view, event) => {
                  if (shortcutKey(event) !== "run") return false;
                  event.preventDefault();
                  if (isAcceptedKey(event)) onRun();
                  return true;
                },
              },
            ]),
          ),
        ]
      : []),
    keymap.of([
      // 補完の一覧が開いているときは、Tab で確定する。閉じているときは、Tab でインデントする
      { key: "Tab", run: acceptCompletion },
      indentWithTab,
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...completionKeymap,
    ]),
  ];
}
