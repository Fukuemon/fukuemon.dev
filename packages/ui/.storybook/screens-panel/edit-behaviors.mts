/**
 * 画面仕様の Markdown の、構成要素の振る舞いの文を 1 つずつ追加、編集、削除する処理の雛形。仕様パネルの手元用の編集が使う。
 *
 * 利用者のリポジトリへ manager.tsx と一緒に写して使う。ブラウザーで動かすので、`scripts/` の解析処理を読まずに、
 * `## 構成要素の詳細` の `### <構成要素名>` の下の `#### 表示`、`#### 活性`、`#### 入力`、`#### 操作` だけを自分で探す。
 *
 * - 編集するのは、これらの見出しの下の 1 段目の箇条書きの行だけにする。改行コード、文の子要素（`API:` の分岐など）、
 *   `#### 値のソース`、末尾の `（テスト: ...）` の印、ほかの行は、バイト単位で変えない。
 * - 子要素を持つ文は消さない。`API:` の分岐を壊さないため、エディターで消す。
 * - 足す先の `####` が無ければ、`#### 概要`、`#### 値のソース`、`#### 表示`、`#### 活性`、`#### 入力`、`#### 操作` の順の位置に作る。
 *   最後の 1 文を消したら、その `####` の見出しも消す。見出しの下に文のほかの行（HTML コメントなど）があれば、文だけを消し、見出しとその行を残す。
 * - 見出しと文は、check-screens と同じく HTML コメントを除いて読み、コードブロックの中の行は読まない。
 *   直すときは行の中のコメントを残す。文の下に字下げで続くコメントの行は、その文に含める。コメントのある文は、パネルでは消さない。
 * - `### <構成要素名>` の詳細の節が無い要素には足さない。エディターで節を足す。
 */

/** パネルで編集できる見出し。 */
export const EDITABLE_ASPECTS = ["表示", "活性", "入力", "操作"] as const;

/** パネルで編集できる見出しの 1 つ。 */
export type EditableAspect = (typeof EDITABLE_ASPECTS)[number];

// constraint: 並びは scripts/screen-markdown-form.mts の DETAIL_ITEM_WORDS と同じにする。雛形は scripts/ を読まない
const DETAIL_ORDER = ["概要", "値のソース", "表示", "活性", "入力", "操作"] as const;
const DETAILS_HEADING = "構成要素の詳細";
const TEST_MARKER = /[（(]テスト[:：]/;
const SECTION_LEVEL = 2;
const ELEMENT_LEVEL = 3;
const ASPECT_LEVEL = 4;

/** 編集できる 1 文。`text` は末尾の印を除いた文で、`marker` は印を含む文の後ろの文字列（無ければ空）。 */
export type EditableSentence = {
  aspect: EditableAspect;
  text: string;
  marker: string;
  hasChildren: boolean;
  /** 文の行か、その下の字下げの行に HTML コメントがあるか。あればパネルでは消さない。 */
  hasComment: boolean;
  /** 1 から数えた行番号。 */
  line: number;
};

/** 1 つの編集。`from` は編集、削除する前の文で、末尾の印を含めない。 */
export type BehaviorEdit =
  | { kind: "add"; element: string; aspect: EditableAspect; text: string }
  | { kind: "replace"; element: string; aspect: EditableAspect; from: string; text: string }
  | { kind: "remove"; element: string; aspect: EditableAspect; from: string };

/** 編集の結果。失敗したときは、元の Markdown を変えずに理由を返す。 */
export type EditResult = { kind: "ok"; markdown: string } | { kind: "error"; detail: string };

type Line = { body: string; eol: string };
type Range = { start: number; end: number };

/**
 * 書き手が入れた文を、パネルで足す、直す文として受けられるかを確かめる。
 *
 * @param text - 入れた文
 * @returns 受けられなければ理由、受けられれば undefined
 * @example
 * validateSentence("名前が空のとき、押せない。"); // => undefined
 * validateSentence("押せない"); // => "「〜のとき、〜する。」の文にし、句点（。）で終える"
 */
export function validateSentence(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return "文が空である";
  if (/[\r\n]/.test(trimmed)) return "1 行の文にする";
  if (/^[-*+]\s/.test(trimmed)) return "箇条書きの記号を付けない";
  if (TEST_MARKER.test(trimmed)) return "（テスト: ...）の印はパネルで書かない。テストの名前と一緒にエディターで編集する";
  if (!/とき[^、。]*、/.test(trimmed) || !trimmed.endsWith("。")) return "「〜のとき、〜する。」の文にし、句点（。）で終える";
  return undefined;
}

/**
 * frontmatter の `id` を読む。選んだファイルが、パネルの今の画面のものかを照らすのに使う。
 *
 * @param markdown - 画面仕様の Markdown
 * @returns 画面 ID。frontmatter に無ければ undefined
 * @example
 * readScreenId("---\nid: user-create-dialog\n---\n"); // => "user-create-dialog"
 */
export function readScreenId(markdown: string): string | undefined {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(markdown);
  const id = match?.[1] === undefined ? undefined : /^id:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(match[1])?.[1];
  return id;
}

/**
 * 構成要素の、編集できる文を見出しの並びで返す。
 *
 * @param markdown - 画面仕様の Markdown
 * @param element - 構成要素名（`### <構成要素名>`）
 * @returns 文の一覧。詳細の節が無ければ undefined
 * @example
 * listSentences(markdown, "「登録する」ボタン")?.map((sentence) => sentence.text);
 * // => ["名前の入力欄が空のとき、押せない。", "状態 `submitting` のとき、押せない。", "押したとき、入力した名前で利用者を登録する。"]
 */
export function listSentences(markdown: string, element: string): EditableSentence[] | undefined {
  const lines = splitLines(markdown);
  const section = findElement(lines, element);
  if (section === undefined) return undefined;
  const views = viewLines(lines);
  const sentences: EditableSentence[] = [];
  for (const aspect of EDITABLE_ASPECTS) {
    const range = findAspect(lines, section, aspect);
    if (range === undefined) continue;
    for (const block of bulletBlocks(lines, range)) {
      const { text, marker } = readSentence(lines, views, block.start);
      sentences.push({ aspect, text, marker, ...blockContents(lines, views, block), line: block.start + 1 });
    }
  }
  return sentences;
}

/**
 * 1 つの編集を当てる。
 *
 * @param markdown - 画面仕様の Markdown
 * @param edit - 当てる編集
 * @returns 編集した Markdown か、当てられない理由
 * @example
 * applyEdit(markdown, { kind: "replace", element: "「登録する」ボタン", aspect: "活性", from: "名前の入力欄が空のとき、押せない。", text: "名前の入力欄が空白だけのとき、押せない。" });
 */
export function applyEdit(markdown: string, edit: BehaviorEdit): EditResult {
  if (!EDITABLE_ASPECTS.some((aspect) => aspect === edit.aspect)) {
    return { kind: "error", detail: `#### ${edit.aspect} はパネルで編集しない。エディターで編集する` };
  }
  if (edit.kind !== "remove") {
    const invalid = validateSentence(edit.text);
    if (invalid !== undefined) return { kind: "error", detail: invalid };
  }
  const lines = splitLines(markdown);
  const section = findElement(lines, edit.element);
  if (section === undefined) {
    return { kind: "error", detail: `### ${edit.element} の詳細の節が無い。節はエディターで足す` };
  }
  const eol = lines.find((line) => line.eol.length > 0)?.eol ?? "\n";
  const range = findAspect(lines, section, edit.aspect);
  if (edit.kind === "add") return { kind: "ok", markdown: joinLines(addSentence(lines, section, range, edit.aspect, edit.text.trim(), eol)) };
  if (range === undefined) return { kind: "error", detail: `### ${edit.element} に #### ${edit.aspect} が無い` };
  const views = viewLines(lines);
  const matches = bulletBlocks(lines, range).filter((block) => readSentence(lines, views, block.start).text === edit.from);
  const [block] = matches;
  if (block === undefined) return { kind: "error", detail: `### ${edit.element} の #### ${edit.aspect} に「${edit.from}」が無い` };
  if (matches.length > 1) return { kind: "error", detail: `### ${edit.element} の #### ${edit.aspect} に「${edit.from}」が ${String(matches.length)} つある。エディターで編集する` };
  const original = lines[block.start];
  if (original === undefined) return { kind: "error", detail: "行を読めない" };
  const sentence = readSentence(lines, views, block.start);
  if (edit.kind === "replace") {
    const comments = sentence.inner.join("");
    const body = `${original.body.slice(0, sentence.start)}${edit.text.trim()}${comments}${original.body.slice(sentence.end)}`;
    const next = [...lines];
    next[block.start] = { body, eol: original.eol };
    return { kind: "ok", markdown: joinLines(next) };
  }
  const contents = blockContents(lines, views, block);
  if (contents.hasChildren) {
    return { kind: "error", detail: `「${edit.from}」には子要素（API: の分岐など）があるので、パネルでは削除しない。エディターで削除する` };
  }
  if (contents.hasComment) {
    return { kind: "error", detail: `「${edit.from}」の行か、その下の行に HTML コメントがあるので、パネルでは削除しない。エディターで削除する` };
  }
  return { kind: "ok", markdown: joinLines(removeSentence(lines, range, block)) };
}

/**
 * 編集を順に当てる。1 つでも当てられなければ、元の Markdown を変えずに理由を返す。
 *
 * @param markdown - 画面仕様の Markdown
 * @param edits - 当てる編集
 * @returns 編集した Markdown か、最初に当てられなかった理由
 * @example
 * applyEdits(markdown, []); // => { kind: "ok", markdown }
 */
export function applyEdits(markdown: string, edits: readonly BehaviorEdit[]): EditResult {
  let current = markdown;
  for (const edit of edits) {
    const result = applyEdit(current, edit);
    if (result.kind === "error") return result;
    current = result.markdown;
  }
  return { kind: "ok", markdown: current };
}

function splitLines(markdown: string): Line[] {
  const lines: Line[] = [];
  const pattern = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  for (const match of markdown.matchAll(pattern)) {
    const [whole, body = "", eol = ""] = match;
    if (whole.length === 0 && match.index >= markdown.length) break;
    lines.push({ body, eol });
  }
  return lines;
}

function joinLines(lines: readonly Line[]): string {
  return lines.map((line) => line.body + line.eol).join("");
}

function headingLevel(body: string): number {
  return /^(#{1,6})\s/.exec(body)?.[1]?.length ?? 0;
}

function headingText(body: string): string {
  return body.replace(/^#{1,6}\s+/, "").trim();
}

/**
 * 1 行の、HTML コメントを除いた見え方。`text` はコメントを除いた行で、`rawIndex[i]` は `text` の i 文字目の元の行での位置。
 * `opaque` はコードブロックの中の行、`endsInComment` は行末の改行が次の行へ続くコメントの中にある行を表す。
 */
type View = { text: string; rawIndex: number[]; opaque: boolean; endsInComment: boolean };

/**
 * 行ごとの見え方を返す。check-screens の解析（parse-screen-markdown.mts）と同じく、先に全文から閉じた HTML コメントを除き、
 * 残りでコードブロックを探す。見出しと箇条書きの判定はこの見え方で行い、書き換えは元の行に対して行う。
 */
function viewLines(lines: readonly Line[]): View[] {
  const markdown = joinLines(lines);
  const hidden = new Array<boolean>(markdown.length).fill(false);
  for (const match of markdown.matchAll(/<!--[\s\S]*?-->/g)) hidden.fill(true, match.index, match.index + match[0].length);
  let offset = 0;
  let fence: string | undefined;
  return lines.map((line) => {
    const rawIndex: number[] = [];
    for (let index = 0; index < line.body.length; index += 1) {
      if (hidden[offset + index] !== true) rawIndex.push(index);
    }
    const text = rawIndex.map((index) => line.body[index] ?? "").join("");
    const endsInComment = line.eol.length > 0 && hidden[offset + line.body.length] === true;
    offset += line.body.length + line.eol.length;
    if (fence !== undefined) {
      if (/^\s{0,3}(`{3,}|~{3,})\s*$/.exec(text)?.[1]?.startsWith(fence) === true) fence = undefined;
      return { text, rawIndex, opaque: true, endsInComment };
    }
    const opener = /^\s{0,3}(`{3,}|~{3,})/.exec(text)?.[1];
    if (opener !== undefined) fence = opener;
    return { text, rawIndex, opaque: opener !== undefined, endsInComment };
  });
}

/** 見出しの深さ。コードブロックの中の行は見出しにしない。 */
function levelAt(views: readonly View[], index: number): number {
  const view = views[index];
  return view === undefined || view.opaque ? 0 : headingLevel(view.text);
}

/** 見出しの文字列。コメントを除いて読む。 */
function headingAt(views: readonly View[], index: number): string {
  return headingText(views[index]?.text ?? "");
}

/** 行を入れる位置を、次の行へ続くコメントの外まで進める。コメントの中に文や見出しを入れないため。 */
function outsideComment(views: readonly View[], at: number): number {
  let next = at;
  while (next > 0 && next < views.length && views[next - 1]?.endsInComment === true) next += 1;
  return next;
}

function findElement(lines: readonly Line[], element: string): Range | undefined {
  const views = viewLines(lines);
  const level = (index: number): number => levelAt(views, index);
  const details = lines.findIndex((_line, index) => level(index) === SECTION_LEVEL && headingAt(views, index) === DETAILS_HEADING);
  if (details < 0) return undefined;
  let detailsEnd = lines.length;
  for (let index = details + 1; index < lines.length; index += 1) {
    const found = level(index);
    if (found > 0 && found <= SECTION_LEVEL) {
      detailsEnd = index;
      break;
    }
  }
  for (let index = details + 1; index < detailsEnd; index += 1) {
    if (level(index) !== ELEMENT_LEVEL || headingAt(views, index) !== element) continue;
    let end = detailsEnd;
    for (let next = index + 1; next < detailsEnd; next += 1) {
      const found = level(next);
      if (found > 0 && found <= ELEMENT_LEVEL) {
        end = next;
        break;
      }
    }
    return { start: index, end };
  }
  return undefined;
}

/** `#### <見出し>` の次の行から、次の見出しの手前までを返す。 */
function findAspect(lines: readonly Line[], section: Range, aspect: string): Range | undefined {
  const views = viewLines(lines);
  for (let index = section.start + 1; index < section.end; index += 1) {
    if (levelAt(views, index) !== ASPECT_LEVEL || headingAt(views, index) !== aspect) continue;
    let end = section.end;
    for (let next = index + 1; next < section.end; next += 1) {
      if (levelAt(views, next) > 0) {
        end = next;
        break;
      }
    }
    return { start: index + 1, end };
  }
  return undefined;
}

/**
 * 1 段目の箇条書きごとに、その行から子要素の最後の行の次までを返す。末尾の空行は含めない。
 * 文の始まりはコメントを除いた行で判定する。字下げの続きは元の行でも判定し、字下げしたコメントだけの行と、
 * 文の中で始まって次の行へ続くコメントの行も、その文に含める。雛形の API の分岐のコメントを、文と切り離さないため。
 * 字下げの無いコメントだけの行は空行と同じに扱い、字下げの無いコードブロックは直前の文をそこで終える。
 */
function bulletBlocks(lines: readonly Line[], range: Range): Range[] {
  const views = viewLines(lines);
  const blocks: Range[] = [];
  let current: Range | undefined;
  for (let index = range.start; index < range.end; index += 1) {
    const view = views[index];
    const body = view?.text ?? "";
    const raw = lines[index]?.body ?? "";
    const commentGoesOn = current !== undefined && current.end === index && views[index - 1]?.endsInComment === true;
    if (current !== undefined && (commentGoesOn || /^\s+\S/.test(raw) || /^\s+\S/.test(body))) {
      current.end = index + 1;
    } else if (view?.opaque !== true && /^-\s+/.test(body)) {
      current = { start: index, end: index + 1 };
      blocks.push(current);
    } else if (body.trim().length > 0) {
      current = undefined;
    }
  }
  return blocks;
}

/** 文の箇条の中に、コメントを除いて見える子要素と、HTML コメントがあるかを返す。 */
function blockContents(lines: readonly Line[], views: readonly View[], block: Range): { hasChildren: boolean; hasComment: boolean } {
  let hasChildren = false;
  let hasComment = false;
  for (let index = block.start; index < block.end; index += 1) {
    const view = views[index];
    const body = lines[index]?.body ?? "";
    if (index > block.start && (view?.text ?? body).trim().length > 0) hasChildren = true;
    if (view !== undefined && view.rawIndex.length !== body.length) hasComment = true;
  }
  return { hasChildren, hasComment };
}

/**
 * 箇条書きの行の文を、コメントを除いて読む。`start` と `end` は文の元の行での範囲、`inner` はその範囲の中のコメントで、
 * 直すときに新しい文の後ろへ残す。
 */
function readSentence(
  lines: readonly Line[],
  views: readonly View[],
  index: number,
): { text: string; marker: string; start: number; end: number; inner: string[] } {
  const body = lines[index]?.body ?? "";
  const rawIndex = views[index]?.rawIndex ?? Array.from({ length: body.length }, (_unused, at) => at);
  const visibleText = views[index]?.text ?? body;
  const prefix = /^-\s+/.exec(visibleText)?.[0].length ?? 0;
  const { text, marker } = splitMarker(visibleText.slice(prefix));
  const start = rawIndex[prefix] ?? body.length;
  const end = text.length === 0 ? start : (rawIndex[prefix + text.length - 1] ?? start) + 1;
  const visible = new Set(rawIndex);
  const inner: string[] = [];
  let run = "";
  for (let at = start; at <= end; at += 1) {
    if (at < end && !visible.has(at)) {
      run += body[at] ?? "";
    } else if (run.length > 0) {
      inner.push(run);
      run = "";
    }
  }
  return { text, marker, start, end, inner };
}

function splitMarker(text: string): { text: string; marker: string } {
  const match = /^(.+。)(\s*[（(]テスト[:：].*)?$/.exec(text.trimEnd());
  const sentence = match?.[1];
  if (sentence === undefined) return { text: text.trim(), marker: "" };
  return { text: sentence, marker: match?.[2] ?? "" };
}

function addSentence(lines: readonly Line[], section: Range, range: Range | undefined, aspect: EditableAspect, text: string, eol: string): Line[] {
  const bullet: Line = { body: `- ${text}`, eol };
  const next = [...lines];
  const views = viewLines(lines);
  if (range !== undefined) {
    const blocks = bulletBlocks(lines, range);
    const last = blocks.at(-1);
    if (last !== undefined) {
      insertLines(next, outsideComment(views, last.end), [bullet], eol);
      return next;
    }
    const blank = (lines[range.start]?.body ?? "").trim().length === 0 && range.start < range.end;
    const at = outsideComment(views, blank ? range.start + 1 : range.start);
    const after = at < lines.length && (lines[at]?.body ?? "").trim().length > 0 ? [{ body: "", eol }] : [];
    insertLines(next, at, [...(blank ? [] : [{ body: "", eol }]), bullet, ...after], eol);
    return next;
  }
  const order = DETAIL_ORDER.indexOf(aspect);
  let at = section.end;
  for (let index = section.start + 1; index < section.end; index += 1) {
    if (levelAt(views, index) !== ASPECT_LEVEL) continue;
    const heading = headingAt(views, index);
    const found = DETAIL_ORDER.findIndex((word) => word === heading);
    if (found > order) {
      at = index;
      break;
    }
  }
  if (at === section.end) {
    while (at > section.start + 1 && (lines[at - 1]?.body ?? "").trim().length === 0) at -= 1;
    insertLines(next, outsideComment(views, at), [{ body: "", eol }, { body: `#### ${aspect}`, eol }, { body: "", eol }, bullet], eol);
    return next;
  }
  insertLines(next, at, [{ body: `#### ${aspect}`, eol }, { body: "", eol }, bullet, { body: "", eol }], eol);
  return next;
}

/** `at` の前に行を入れる。直前の行がファイルの末尾で改行を持たなければ、その行に改行を足し、入れた最後の行を改行の無い行にする。 */
function insertLines(lines: Line[], at: number, inserted: readonly Line[], eol: string): void {
  const previous = lines[at - 1];
  if (previous === undefined || previous.eol !== "" || inserted.length === 0) {
    lines.splice(at, 0, ...inserted);
    return;
  }
  lines[at - 1] = { body: previous.body, eol };
  const last = inserted.length - 1;
  lines.splice(at, 0, ...inserted.map((line, index) => (index === last ? { body: line.body, eol: "" } : line)));
}

function removeSentence(lines: readonly Line[], range: Range, block: Range): Line[] {
  const next = [...lines];
  const othersRemain = lines.slice(range.start, range.end).some((line, offset) => {
    const index = range.start + offset;
    return (index < block.start || index >= block.end) && line.body.trim().length > 0;
  });
  if (othersRemain) {
    next.splice(block.start, block.end - block.start);
    return next;
  }
  const heading = range.start - 1;
  next.splice(heading, range.end - heading);
  return next;
}
