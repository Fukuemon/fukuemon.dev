/**
 * 仕様パネルの手元用の編集で、利用者が選んだ画面仕様の Markdown を読み、照らしてから保存する処理の雛形。
 *
 * 利用者のリポジトリへ manager.tsx と edit-behaviors.mts と一緒に写して使う。ファイルは `MarkdownFile` の型で受けるので、
 * ブラウザーの File System Access API のハンドルからも、node のテストの作り物からも呼べる。
 *
 * - 読んだときの内容を変更案の元にする。版はバイト列の sha256 で照らし、`build-screen-spec.mts --panel local` の sha256 と同じ値にする。
 * - 書き込みの権限を得て書き込み口を開いた後、書く直前に読み直し、読んだときの版と違えば書き込まず、今の内容を返す。当て直すかは利用者が決める。
 * - 書いた後に読み直し、書いた内容と同じかを確かめる。
 * - 読み込みと書き込みの失敗は例外にせず、理由を返す。変更案は呼ぶ側が持ったままにする。
 */
import { applyEdits, readScreenId, type BehaviorEdit } from "./edit-behaviors.mts";

const HEX_RADIX = 16;
const HEX_WIDTH = 2;

/**
 * 選んだ Markdown のファイル。`openWriter` が無いファイルは、変更案をコピーしてエディターで保存する。
 *
 * `openWriter` は書き込みの権限を求め、書き込み口を開く。開いた後も `read` は書く前の内容を返し、`close` で内容を置き換え、
 * `abort` で何も書かずに閉じる。
 */
export type MarkdownFile = {
  name: string;
  read(): Promise<Uint8Array>;
  openWriter?: () => Promise<MarkdownWriter>;
};

/** 開いた書き込み口。 */
export type MarkdownWriter = {
  write(text: string): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
};

/** 読んだファイルの内容と版。 */
export type LoadedMarkdown = { text: string; sha256: string };

/** 読んだ結果。`stale` は、パネルのデータを作った後にファイルが変わったこと。 */
export type LoadResult =
  | { kind: "loaded"; loaded: LoadedMarkdown; stale: boolean }
  | { kind: "wrong-screen"; found: string | undefined }
  | { kind: "error"; detail: string };

/** 保存の結果。`conflict` と `error` のときは何も書いていないか、書いたかを確かめられなかった。 */
export type SaveResult =
  | { kind: "saved"; loaded: LoadedMarkdown }
  | { kind: "conflict"; current: LoadedMarkdown }
  | { kind: "invalid"; detail: string }
  | { kind: "error"; detail: string };

/**
 * 画面ごとの編集の状態。`conflict` は、保存の前に読み直した今の内容が、読んだときと違ったときの今の内容。
 * `saving` は保存の途中で true にする。編集の欄は Story を切り替えると作り直すので、同じファイルへの保存を重ねない印もここに持つ。
 */
export type EditorSession = {
  file: MarkdownFile;
  loaded: LoadedMarkdown;
  edits: BehaviorEdit[];
  notice?: Notice | undefined;
  conflict?: LoadedMarkdown;
  saving?: boolean;
};

/** 編集の欄に出す知らせ。`kind` で色と data 属性を変える。 */
export type Notice = { kind: "saved" | "error" | "copied"; text: string };

/** 行の差の 1 行。 */
export type DiffLine = { kind: "same" | "removed" | "added"; text: string };

/**
 * ファイルを読み、パネルの画面のものかと、パネルのデータと同じ版かを確かめる。
 *
 * @param file - 選んだファイル
 * @param expected - パネルの画面 ID と、パネルのデータを作ったときの sha256
 * @returns 読んだ結果
 * @example
 * await loadMarkdown(file, { screenId: "user-create-dialog", sha256: panelSha });
 * // => { kind: "loaded", loaded: { text, sha256 }, stale: false }
 */
export async function loadMarkdown(file: MarkdownFile, expected: { screenId: string; sha256?: string }): Promise<LoadResult> {
  const read = await readMarkdown(file);
  if (read.kind === "error") return read;
  const found = readScreenId(read.loaded.text);
  if (found !== expected.screenId) return { kind: "wrong-screen", found };
  return { kind: "loaded", loaded: read.loaded, stale: expected.sha256 !== undefined && expected.sha256 !== read.loaded.sha256 };
}

/**
 * 変更案を読んだときの内容に当て、ファイルが読んだときのままなら書く。
 *
 * @param file - 選んだファイル。`openWriter` を持つもの
 * @param base - 読んだときの内容と版
 * @param edits - 変更案
 * @returns 保存の結果
 * @example
 * await saveEdits(file, base, [{ kind: "remove", element: "「登録する」ボタン", aspect: "活性", from: "名前の入力欄が空のとき、押せない。" }]);
 * // => { kind: "saved", loaded: { text, sha256 } }
 */
export async function saveEdits(file: MarkdownFile, base: LoadedMarkdown, edits: readonly BehaviorEdit[]): Promise<SaveResult> {
  if (file.openWriter === undefined) return { kind: "error", detail: "このファイルには書けない。変更案をコピーしてエディターで保存する" };
  const proposal = applyEdits(base.text, edits);
  if (proposal.kind === "error") return { kind: "invalid", detail: proposal.detail };
  let writer: MarkdownWriter;
  try {
    writer = await file.openWriter();
  } catch (error) {
    return { kind: "error", detail: `書けない: ${describe(error)}` };
  }
  // constraint: 権限の確認で待つ間にもファイルは変わりうるので、書き込み口を開いた後、書く直前に照らす
  const current = await readMarkdown(file);
  if (current.kind === "error" || current.loaded.sha256 !== base.sha256) {
    await writer.abort().catch(() => undefined);
    return current.kind === "error" ? current : { kind: "conflict", current: current.loaded };
  }
  try {
    await writer.write(proposal.markdown);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => undefined);
    return { kind: "error", detail: `書けない: ${describe(error)}` };
  }
  const written = await readMarkdown(file);
  if (written.kind === "error") return { kind: "error", detail: `書いた後に読めない: ${written.detail}` };
  if (written.loaded.text !== proposal.markdown) return { kind: "error", detail: "書いた後に読んだ内容が変更案と違う。エディターで確かめる" };
  return { kind: "saved", loaded: written.loaded };
}

/**
 * 保存の結果を、保存を始めたときのファイルと読んだ内容と変更案に結び付けて、今の編集の状態に当てる。
 *
 * - 保存の間にファイルを開き直したか読み直したときは、結果を今の状態に当てず、知らせだけを出す。
 * - 保存したときは、保存の間に足した変更案を残し、保存した変更案だけを取り除く。
 *   保存の間に取り下げた変更案もファイルには書いているので、そのことを知らせる。
 *
 * @param previous - 今の編集の状態
 * @param request - 保存を始めたときの編集の状態
 * @param result - `saveEdits` の結果
 * @returns 次の編集の状態
 * @example
 * update((previous) => settleSave(previous, request, await saveEdits(request.file, request.loaded, request.edits)));
 */
export function settleSave(previous: EditorSession | undefined, request: EditorSession, result: SaveResult): EditorSession | undefined {
  if (previous === undefined) return previous;
  if (previous.file !== request.file || previous.loaded !== request.loaded) {
    const done = result.kind === "saved" ? `${request.file.name} に保存した。` : "保存できなかった。";
    return { ...previous, notice: { kind: "error", text: `${done}保存の間にファイルを開き直したか読み直したので、結果をこの変更案に当てない。ファイルを開き直して確かめる。` } };
  }
  switch (result.kind) {
    case "saved": {
      const saved = `${previous.file.name} に保存した。`;
      const prefixKept = previous.edits.length >= request.edits.length && request.edits.every((edit, index) => previous.edits[index] === edit);
      if (prefixKept) return { file: previous.file, loaded: result.loaded, edits: previous.edits.slice(request.edits.length), notice: { kind: "saved", text: saved } };
      return {
        file: previous.file,
        loaded: result.loaded,
        edits: previous.edits.filter((edit) => !request.edits.includes(edit)),
        notice: { kind: "error", text: `${saved}保存の間に取り下げた変更案もファイルに書いた。差を確かめ、要らなければ戻す変更案を足す。` },
      };
    }
    case "conflict":
      return { ...previous, conflict: result.current, notice: { kind: "error", text: "読んだ後にファイルがほかで変わったので、書いていない。今の内容との差を確認する。" } };
    case "invalid":
    case "error":
      return { ...previous, notice: { kind: "error", text: result.detail } };
  }
}

/**
 * 競合の後に読み直した結果を、今の編集の状態に当てる。読めたら今の内容を元にして変更案を当て直し、競合を消す。
 *
 * 読めないときと別の画面のファイルだったときは、元の内容と変更案と競合を残し、理由を知らせる。
 * 読み直す間にファイルを開き直していたら、結果を当てない。
 *
 * @param previous - 今の編集の状態
 * @param file - 読み直したファイル
 * @param result - `loadMarkdown` の結果
 * @param screenId - パネルの画面 ID
 * @returns 次の編集の状態
 * @example
 * update((previous) => settleReload(previous, session.file, await loadMarkdown(session.file, { screenId }), screenId));
 */
export function settleReload(previous: EditorSession | undefined, file: MarkdownFile, result: LoadResult, screenId: string): EditorSession | undefined {
  if (previous === undefined || previous.file !== file) return previous;
  switch (result.kind) {
    case "loaded":
      return { file: previous.file, loaded: result.loaded, edits: previous.edits };
    case "wrong-screen":
      return { ...previous, notice: { kind: "error", text: `読み直したファイルの id は ${result.found ?? "（無し）"} で、この画面の ${screenId} ではない。ファイルを開き直す。` } };
    case "error":
      return { ...previous, notice: { kind: "error", text: result.detail } };
  }
}

/**
 * バイト列の sha256 を 16 進で返す。`build-screen-spec.mts` の panel.json の sha256 と同じ値になる。
 *
 * @param bytes - ファイルの内容
 * @returns 64 文字の 16 進
 * @example
 * await sha256Hex(new TextEncoder().encode("")); // => "e3b0c442..."
 */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(HEX_RADIX).padStart(HEX_WIDTH, "0")).join("");
}

/**
 * 2 つの文字列の行の差を、共通の部分列から求める。変更案と、競合したときの今の内容を見せるのに使う。
 *
 * @param before - 前の内容
 * @param after - 後の内容
 * @returns 行ごとの差
 * @example
 * diffLines("a\nb\n", "a\nc\n");
 * // => [{ kind: "same", text: "a" }, { kind: "removed", text: "b" }, { kind: "added", text: "c" }, { kind: "same", text: "" }]
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const left = before.split(/\r\n|\n|\r/);
  const right = after.split(/\r\n|\n|\r/);
  const widths = Array.from({ length: left.length + 1 }, () => new Array<number>(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      const row = widths[i];
      if (row === undefined) continue;
      row[j] = left[i] === right[j] ? (widths[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(widths[i + 1]?.[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      lines.push({ kind: "same", text: left[i] ?? "" });
      i += 1;
      j += 1;
    } else if (i < left.length && (j >= right.length || (widths[i + 1]?.[j] ?? 0) >= (widths[i]?.[j + 1] ?? 0))) {
      lines.push({ kind: "removed", text: left[i] ?? "" });
      i += 1;
    } else {
      lines.push({ kind: "added", text: right[j] ?? "" });
      j += 1;
    }
  }
  return lines;
}

/**
 * File System Access API のハンドルを `MarkdownFile` にする。書くときに権限を求める。
 *
 * @param handle - `showOpenFilePicker` が返したハンドル
 * @returns 読み書きできるファイル
 * @example
 * const [handle] = await window.showOpenFilePicker();
 * const file = fromFileHandle(handle);
 */
export function fromFileHandle(handle: WritableFileHandle): MarkdownFile {
  return {
    name: handle.name,
    read: async () => new Uint8Array(await (await handle.getFile()).arrayBuffer()),
    openWriter: async () => {
      const permission = (await handle.requestPermission?.({ mode: "readwrite" })) ?? "granted";
      if (permission !== "granted") throw new Error("書き込みの権限が無い");
      // constraint: createWritable は一時のファイルに書き、close で置き換える。それまで getFile は書く前の内容を返す
      return handle.createWritable();
    },
  };
}

/**
 * `<input type="file">` で選んだファイルを、読むだけの `MarkdownFile` にする。File System Access API の無いブラウザーで使う。
 *
 * @param file - 選んだファイル
 * @returns 読むだけのファイル
 * @example
 * const file = fromInputFile(input.files[0]);
 */
export function fromInputFile(file: Blob & { name: string }): MarkdownFile {
  return { name: file.name, read: async () => new Uint8Array(await file.arrayBuffer()) };
}

/** File System Access API のファイルのハンドルのうち、ここで使う部分。TypeScript の DOM の型に無いので、ここで定める。 */
export type WritableFileHandle = {
  name: string;
  getFile(): Promise<Blob>;
  createWritable(): Promise<MarkdownWriter>;
  requestPermission?: (descriptor: { mode: "readwrite" }) => Promise<"granted" | "denied" | "prompt">;
};

/** `showOpenFilePicker` の、ここで使う部分。 */
export type OpenFilePicker = (options: {
  multiple?: boolean;
  types?: { description: string; accept: Record<string, string[]> }[];
}) => Promise<WritableFileHandle[]>;

/**
 * ブラウザーが File System Access API でファイルを開けるなら、その関数を返す。
 *
 * @param scope - `window` など、`showOpenFilePicker` を持ちうる値
 * @returns 開く関数。無ければ undefined
 * @example
 * findOpenFilePicker(window); // Chromium では関数、Firefox と Safari では undefined
 */
export function findOpenFilePicker(scope: object): OpenFilePicker | undefined {
  const picker: unknown = Reflect.get(scope, "showOpenFilePicker");
  if (typeof picker !== "function") return undefined;
  return async (options) => {
    const handles: unknown = await Reflect.apply(picker, scope, [options]);
    return Array.isArray(handles) ? handles.filter(isFileHandle) : [];
  };
}

function isFileHandle(value: unknown): value is WritableFileHandle {
  return typeof value === "object" && value !== null && typeof Reflect.get(value, "getFile") === "function" && typeof Reflect.get(value, "createWritable") === "function";
}

async function readMarkdown(file: MarkdownFile): Promise<{ kind: "ok"; loaded: LoadedMarkdown } | { kind: "error"; detail: string }> {
  try {
    const bytes = await file.read();
    return { kind: "ok", loaded: { text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes), sha256: await sha256Hex(bytes) } };
  } catch (error) {
    return { kind: "error", detail: `読めない: ${describe(error)}` };
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
