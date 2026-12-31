import type { NodeRuntime } from "@fukuemon/node-runtime";

import type { EditorConnection, EditorDocument } from "./CodeEditor.container";

/**
 * エディタと、実行環境の 1 つのファイルをつなぐ。開いたときにファイルを読み、コマンドがファイルを書き換えたら読み直す。
 * 最初に読めるまで、エディタは入力を受け付けない。読めないファイルは、読み取り専用のまま空で出す。
 * 返す input は、訪問者の入力のたびに呼び、ファイルに書き込む。最後の書き込みが成功したら 1 回読み直し、失敗したら次の通知まで読み直さない。
 * 読み直しの結果は、後に始めた読み直しがあるときと、開始時か途中に input の書き込みがあったときは使わない。
 * ただし、後に始めた読み込みが失敗したか使えないときは、全ての読み込みが終わった後に、後に入力が無く、出した中身より後に始めて読めたものがあれば使う。
 */
export function syncFile(
  files: NodeRuntime["files"],
  path: string,
  document: EditorDocument,
): EditorConnection {
  let writing = 0;
  let inputVersion = 0;
  let loadVersion = 0;
  let latestWriteFailed = false;
  let loaded = false;
  let closed = false;
  let loading = 0;
  let shownVersion = 0;
  let fallback: { version: number; inputVersion: number; text: string } | undefined;

  const show = (text: string, version: number) => {
    shownVersion = version;
    if (text !== document.read()) document.replace(text, { initial: !loaded });
    if (!loaded) {
      loaded = true;
      document.setEditable(true);
    }
  };

  const load = async () => {
    const version = ++loadVersion;
    const writingAtStart = writing > 0;
    const inputVersionAtStart = inputVersion;
    loading++;
    const text = await files.read(path).catch((error: unknown) => {
      console.error(`${path} を読めない`, error);
      return undefined;
    });
    loading--;
    if (closed) return;
    const usable = text !== undefined && !writingAtStart && inputVersion === inputVersionAtStart;
    if (usable && version === loadVersion) show(text, version);
    if (usable && version > (fallback?.version ?? 0)) {
      fallback = { version, inputVersion: inputVersionAtStart, text };
    }
    // constraint: 後に入力があるか、後に始めた読み込みを出した後は使わない。新しい中身を古い中身に置き換えないためである
    if (
      loading === 0 &&
      fallback?.inputVersion === inputVersion &&
      fallback.version > shownVersion
    ) {
      show(fallback.text, fallback.version);
    }
  };

  void load();
  const unsubscribe = files.changes.subscribe((paths) => {
    if (paths.includes(path)) void load();
  });

  return {
    input: (text: string) => {
      const version = ++inputVersion;
      writing++;
      void files
        .write(path, text)
        .then(
          () => false,
          (error: unknown) => {
            console.error(`${path} に書き込めない`, error);
            return true;
          },
        )
        .then((failed) => {
          writing--;
          if (version === inputVersion) latestWriteFailed = failed;
          if (writing === 0 && !latestWriteFailed && !closed) void load();
        });
    },
    close: () => {
      closed = true;
      unsubscribe();
    },
  };
}
