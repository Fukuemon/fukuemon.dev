import { type DeviceInfo, isAppleTouchDevice } from "@fukuemon/ui/ios-viewport";

import { createStore } from "../../../../shared/store/store";
import type { Store } from "@fukuemon/node-runtime";

// constraint: CSI と SS3 の列は ESC と 1 文字で始まる(出典: https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
const SEQUENCE_PREFIX_LENGTH = 2;

const ESC = "\u001B";

const NPM_INSTALL_COMMANDS = new Set(["i", "install", "ci", "add", "create"]);

/**
 * 重い install を始めるコマンドの行なら true を返す。
 * `npm i`、`npm install`、`npm ci`、`npm add`、`npm create`、名前を続けた `npm init`、`npx`、`pnpm`、`yarn` で始まる行に当てる。
 */
export function isInstallCommand(line: string): boolean {
  const [command, sub, ...rest] = line.trim().split(/\s+/u);
  if (command === "npx" || command === "pnpm" || command === "yarn") return true;
  if (command !== "npm" || sub === undefined) return false;
  if (NPM_INSTALL_COMMANDS.has(sub)) return true;
  return sub === "init" && rest.some((word) => !word.startsWith("-"));
}

/** 端末への入力を 1 行ずつ組み立てる。read は、入力で Enter まで確定した行を返す。 */
export type LineReader = { read: (data: string) => string[] };

/**
 * 端末への入力から、シェルの行を組み立てる。
 * 左右の矢印、Home、End はカーソルを動かし、Backspace と Delete はカーソルの前と後ろの文字を消す。Ctrl+C と Ctrl+U は行を空にする。
 * 上下の矢印（履歴）、Tab（補完）、Alt と組んだキー、ほかの制御の文字の後は、シェルの行を知れないので、その行を Enter まで返さない。
 * 括弧付き貼り付けの印と端末の応答は、行に入れない。
 */
export function createLineReader(): LineReader {
  let chars: string[] = [];
  let cursor = 0;
  let unreadable = false;
  const clear = () => {
    chars = [];
    cursor = 0;
    unreadable = false;
  };
  /** CSI と SS3 の列の終わりの文字と引数に当たる動き。修飾のキーと組んだ矢印（単語の移動など）は、行き先を知れないので読めない行にする。当たらない列は行を変えない。 */
  const move = (params: string, final: string) => {
    if (final !== "~" && (params === "" || params === "1")) {
      if (final === "C") cursor = Math.min(cursor + 1, chars.length);
      else if (final === "D") cursor = Math.max(cursor - 1, 0);
      else if (final === "H") cursor = 0;
      else if (final === "F") cursor = chars.length;
      else if (final === "A" || final === "B") unreadable = true;
      return;
    }
    if (final === "~") {
      if (params === "3") chars.splice(cursor, 1);
      else if (params === "1" || params === "7") cursor = 0;
      else if (params === "4" || params === "8") cursor = chars.length;
      return;
    }
    if (/^1;\d+$/u.test(params) && /^[ABCDFH]$/u.test(final)) unreadable = true;
  };
  return {
    read: (data) => {
      const lines: string[] = [];
      const input = Array.from(data);
      for (let index = 0; index < input.length; index++) {
        const char = input[index] ?? "";
        if (char === ESC) {
          const next = input[index + 1];
          if (next === "[") {
            let end = index + SEQUENCE_PREFIX_LENGTH;
            while (end < input.length && !/[@-~]/u.test(input[end] ?? "")) end++;
            if (end < input.length)
              move(input.slice(index + SEQUENCE_PREFIX_LENGTH, end).join(""), input[end] ?? "");
            index = end;
          } else if (next === "O") {
            const final = input[index + SEQUENCE_PREFIX_LENGTH];
            if (final !== undefined) move("", final);
            index += SEQUENCE_PREFIX_LENGTH;
          } else if (next !== undefined) {
            unreadable = true;
            index++;
          }
        } else if (char === "\r" || char === "\n") {
          if (!unreadable) lines.push(chars.join(""));
          clear();
        } else if (char === "\u007F" || char === "\b") {
          if (cursor > 0) chars.splice(--cursor, 1);
        } else if (char === "\u0003" || char === "\u0015") {
          clear();
        } else if (char < " ") {
          unreadable = true;
        } else {
          chars.splice(cursor++, 0, char);
        }
      }
      return lines;
    },
  };
}

/** install の前の注意を、このタブで出したことを置く sessionStorage のキー。 */
export const INSTALL_WARNING_KEY = "playground-install-warning";

/** ターミナルの install のコマンドを見て、メモリ不足の注意を出すかを持つ。createInstallWarning が作る。 */
export type InstallWarning = {
  /** install の前の注意を出しているか。 */
  shown: Store<boolean>;
  /** シェルの端末への入力を読む。Enter の行が install のコマンドで、このタブでまだ出していなければ、注意を出す。 */
  read: (terminal: object, data: string) => void;
  /** 注意を消す。「実行」と「実行環境を起動し直す」で呼ぶ。 */
  dismiss: () => void;
};

/** createInstallWarning で差し替える依存。device は iOS と iPadOS の判定に使う端末の情報（省くと navigator）、storage は注意を出したことを置く保存先（省くと sessionStorage）である。 */
export type InstallWarningOptions = {
  device?: DeviceInfo | undefined;
  storage?: () => Storage;
};

/**
 * iOS と iPadOS のときだけ、ターミナルで install のコマンドを打ったら注意を出す。注意は 1 つのタブで 1 回だけ出す。
 * sessionStorage を取得できないか読み書きできないときは、出したことをこの関数の中に覚え、そのページで 1 回だけ出す。例外は入力の処理に伝えない。
 */
export function createInstallWarning({
  device = globalThis.navigator,
  storage = () => globalThis.sessionStorage,
}: InstallWarningOptions = {}): InstallWarning {
  const shown = createStore(false);
  const active = device !== undefined && isAppleTouchDevice(device);
  const readers = new WeakMap<object, LineReader>();
  let shownOnPage = false;
  const shownInTab = () => {
    try {
      return storage().getItem(INSTALL_WARNING_KEY) === "1";
    } catch {
      return false;
    }
  };
  const remember = () => {
    shownOnPage = true;
    try {
      storage().setItem(INSTALL_WARNING_KEY, "1");
    } catch {
      // constraint: 書けないときも、shownOnPage で、このページでは出し直さない
    }
  };
  return {
    shown,
    read: (terminal, data) => {
      if (!active) return;
      let reader = readers.get(terminal);
      if (!reader) {
        reader = createLineReader();
        readers.set(terminal, reader);
      }
      for (const line of reader.read(data)) {
        if (!isInstallCommand(line) || shownOnPage || shownInTab()) continue;
        remember();
        shown.set(true);
      }
    },
    dismiss: () => shown.set(false),
  };
}
