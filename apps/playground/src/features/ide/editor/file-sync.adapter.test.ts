import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { syncFile } from "./file-sync.adapter";
import { fakeRuntimeFiles } from "../session/fake-session.adapter";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(initial: string) {
  let contents = initial;
  const listeners = new Set<(paths: readonly string[]) => void>();
  const files = fakeRuntimeFiles({
    read: vi.fn(async () => contents),
    write: vi.fn(async (_: string, text: string) => {
      contents = text;
    }),
    changes: {
      subscribe: (onChange: (paths: readonly string[]) => void) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
    },
  });
  let doc = "";
  const document = {
    read: () => doc,
    replace: vi.fn((text: string, _options?: { initial?: boolean }) => {
      doc = text;
    }),
    setEditable: vi.fn(),
  };
  return {
    files,
    document,
    setDoc: (text: string) => {
      doc = text;
    },
    getDoc: () => doc,
    /** コマンドがファイルを書き換えたときと同じく、中身を変えて通知する。 */
    changeFromCommand: (text: string, path = "index.js") => {
      contents = text;
      for (const listener of listeners) listener([path]);
    },
    listeners: () => listeners.size,
  };
}

/** 次の読み込みを、resolve を呼ぶまで終わらせない。 */
function pendingRead(files: ReturnType<typeof setup>["files"]) {
  let resolve: (value: string) => void = () => undefined;
  const promise = new Promise<string>((r) => (resolve = r));
  vi.mocked(files.read).mockImplementationOnce(() => promise);
  return { resolve: (value: string) => resolve(value) };
}

/** 次の書き込みを、resolve を呼ぶまでファイルに反映せず、終わらせない。 */
function pendingWrite(files: ReturnType<typeof setup>["files"]) {
  let resolve: (value: void) => void = () => undefined;
  const promise = new Promise<void>((r) => (resolve = r));
  const write = vi.mocked(files.write).getMockImplementation();
  vi.mocked(files.write).mockImplementationOnce(async (path, contents) => {
    await promise;
    await write?.(path, contents);
  });
  return { resolve: () => resolve() };
}

/** 開いて、最初の読み込みを終えた状態。 */
async function opened(initial: string) {
  const s = setup(initial);
  const sync = syncFile(s.files, "index.js", s.document);
  await flush();
  return { ...s, sync };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("syncFile", () => {
  it("開いたときに、ファイルの中身を、元に戻す履歴に入れずにエディタに写す", async () => {
    const s = await opened("hello");
    expect(s.document.replace.mock.calls).toStrictEqual([["hello", { initial: true }]]);
  });

  it("最初に読めたら、入力を受け付ける", async () => {
    const s = await opened("hello");
    expect(s.document.setEditable.mock.calls).toStrictEqual([[true]]);
  });

  it("読めないときは、入力を受け付けない", async () => {
    const s = setup("a");
    vi.mocked(s.files.read).mockRejectedValueOnce(new Error("ENOENT"));
    syncFile(s.files, "index.js", s.document);
    await flush();
    expect(s.document.setEditable).not.toHaveBeenCalled();
  });

  it("入力を、ファイルに書き込む", async () => {
    const s = await opened("");
    s.sync.input("typed");
    expect(s.files.write).toHaveBeenCalledWith("index.js", "typed");
  });

  it("コマンドがファイルを書き換えたときは、元に戻す履歴に入れて、エディタの中身を置き換える", async () => {
    const s = await opened("a");
    s.changeFromCommand("b");
    await flush();
    expect(s.document.replace.mock.calls.at(-1)).toStrictEqual(["b", { initial: false }]);
  });

  it("ほかのファイルの通知では、読み直さない", async () => {
    const s = await opened("a");
    s.changeFromCommand("b", "other.js");
    await flush();
    expect(s.getDoc()).toBe("a");
  });

  it("自分が書いた中身の通知では、置き換えない", async () => {
    const s = await opened("a");
    s.setDoc("typed");
    s.sync.input("typed");
    await flush();
    s.changeFromCommand("typed");
    await flush();
    expect(s.document.replace).toHaveBeenCalledTimes(1);
  });

  it("書き込みの途中の通知では、置き換えない", async () => {
    const s = await opened("");
    vi.mocked(s.files.write).mockImplementationOnce(() => new Promise(() => undefined));
    s.setDoc("x");
    s.sync.input("x");
    s.changeFromCommand("old");
    await flush();
    expect(s.getDoc()).toBe("x");
  });

  it("書き込みが失敗しても、後の通知で読み直す", async () => {
    const s = await opened("");
    vi.mocked(s.files.write).mockRejectedValueOnce(new Error("EACCES"));
    s.sync.input("x");
    await flush();
    s.changeFromCommand("from command");
    await flush();
    expect(s.getDoc()).toBe("from command");
  });

  it("読み込みの途中で閉じたときは、読めた後も置き換えない", async () => {
    const s = setup("late");
    let resolve: (text: string) => void = () => undefined;
    vi.mocked(s.files.read).mockImplementationOnce(() => new Promise<string>((r) => (resolve = r)));
    const sync = syncFile(s.files, "index.js", s.document);
    sync.close();
    resolve("late");
    await flush();
    expect(s.document.replace).not.toHaveBeenCalled();
  });

  it("読み込みの途中に入力があれば、書き込みが終わった後に読み込みが返っても置き換えない", async () => {
    const s = await opened("initial");
    let resolveRead: (text: string) => void = () => undefined;
    vi.mocked(s.files.read).mockImplementationOnce(
      () => new Promise<string>((resolve) => (resolveRead = resolve)),
    );
    s.changeFromCommand("stale");
    s.setDoc("typed");
    s.sync.input("typed");
    await flush();
    resolveRead("stale");
    await flush();
    expect(s.getDoc()).toBe("typed");
  });

  it("閉じると、変更の通知の購読を外す", async () => {
    const s = await opened("a");
    s.sync.close();
    expect(s.listeners()).toBe(0);
  });

  it("後に始めた読み込みより遅れて届いた古い中身では、置き換えない", async () => {
    const s = await opened("a");
    const stale = pendingRead(s.files);
    s.changeFromCommand("old");
    s.changeFromCommand("new");
    await flush();
    stale.resolve("old");
    await flush();
    expect(s.getDoc()).toBe("new");
  });

  it.each(["", "origina"])(
    "書き込みの途中に始めた読み込みが、書き込みの後に %j を返しても置き換えない",
    async (result) => {
      const s = await opened("original");
      const write = pendingWrite(s.files);
      s.setDoc("original!");
      s.sync.input("original!");
      const read = pendingRead(s.files);
      s.changeFromCommand("original");
      write.resolve();
      await flush();
      read.resolve(result);
      await flush();
      expect(s.getDoc()).toBe("original!");
    },
  );

  it("続けて打つと、最後の書き込みの後に 1 回だけ読み直し、エディタとファイルが一致する", async () => {
    const s = await opened("");
    vi.mocked(s.files.read).mockClear();
    for (const text of ["a", "ab", "abc"]) {
      s.setDoc(text);
      s.sync.input(text);
    }
    await flush();
    expect(s.files.read).toHaveBeenCalledTimes(1);
    expect(s.getDoc()).toBe("abc");
    expect(await s.files.read("index.js")).toBe("abc");
  });

  it("前の書き込みが残っている間は、読み直さない", async () => {
    const s = await opened("");
    const first = pendingWrite(s.files);
    vi.mocked(s.files.read).mockClear();
    s.sync.input("a");
    s.sync.input("ab");
    await flush();
    expect(s.files.read).not.toHaveBeenCalled();
    first.resolve();
    await flush();
    expect(s.files.read).toHaveBeenCalledTimes(1);
  });

  it("書き込みの後の読み直しの間に次の入力があれば、結果を使わない", async () => {
    const s = await opened("");
    const read = pendingRead(s.files);
    s.setDoc("a");
    s.sync.input("a");
    await flush();
    pendingWrite(s.files);
    s.setDoc("ab");
    s.sync.input("ab");
    read.resolve("a");
    await flush();
    expect(s.getDoc()).toBe("ab");
  });

  it("最後の書き込みが失敗したときは、読み直さずに入力した中身を残す", async () => {
    const s = await opened("old");
    vi.mocked(s.files.read).mockClear();
    vi.mocked(s.files.write).mockRejectedValueOnce(new Error("EACCES"));
    s.setDoc("typed");
    s.sync.input("typed");
    await flush();
    expect(s.files.read).not.toHaveBeenCalled();
    expect(s.getDoc()).toBe("typed");
  });

  it("コマンドが中身を書き換えた後に、前に打った中身へ戻しても、エディタに写す", async () => {
    const s = await opened("");
    s.setDoc("x");
    s.sync.input("x");
    await flush();
    s.changeFromCommand("y");
    await flush();
    s.changeFromCommand("x");
    await flush();
    expect(s.document.replace.mock.calls.at(-1)).toStrictEqual(["x", { initial: false }]);
  });

  it("起動の途中の空の中身は、後の通知で直り、打った文字がファイルに残る", async () => {
    const s = await opened("original");
    s.setDoc("original!");
    s.sync.input("original!");
    await flush();
    vi.mocked(s.files.read).mockResolvedValueOnce("");
    s.changeFromCommand("original!");
    await flush();
    s.changeFromCommand("original!");
    await flush();
    expect(s.getDoc()).toBe("original!");
    s.setDoc(`${s.getDoc()}a`);
    s.sync.input(s.getDoc());
    await flush();
    expect(await s.files.read("index.js")).toBe("original!a");
  });

  it("最初の読み込みが後の読み込みに替わっても、入力を受け付け、元に戻す履歴に入れずに写す", async () => {
    const s = setup("new");
    const first = pendingRead(s.files);
    syncFile(s.files, "index.js", s.document);
    s.changeFromCommand("new");
    await flush();
    first.resolve("old");
    await flush();
    expect(s.document.replace.mock.calls).toStrictEqual([["new", { initial: true }]]);
    expect(s.document.setEditable.mock.calls).toStrictEqual([[true]]);
  });

  it.each(["先の読み込みが先", "後の失敗が先"])(
    "開いた直後の後の読み込みだけが失敗したら、先に読めた中身を出して入力を受け付ける（%s）",
    async (order) => {
      const s = setup("hello");
      const first = pendingRead(s.files);
      let fail: () => void = () => undefined;
      vi.mocked(s.files.read).mockImplementationOnce(
        () => new Promise<string>((_, reject) => (fail = () => reject(new Error("読めない")))),
      );
      syncFile(s.files, "index.js", s.document);
      s.changeFromCommand("hello!");
      const steps = [() => first.resolve("hello"), () => fail()];
      for (const step of order === "先の読み込みが先" ? steps : [...steps].reverse()) {
        step();
        await flush();
      }
      expect(s.document.replace.mock.calls).toStrictEqual([["hello", { initial: true }]]);
      expect(s.document.setEditable.mock.calls).toStrictEqual([[true]]);
    },
  );

  it("読めて入力した後は、遅れて届いた失敗の後も、古い中身に置き換えない", async () => {
    const s = setup("old");
    const first = pendingRead(s.files);
    const sync = syncFile(s.files, "index.js", s.document);
    s.changeFromCommand("new");
    await flush();
    s.setDoc("typed");
    sync.input("typed");
    await flush();
    first.resolve("old");
    vi.mocked(s.files.read).mockRejectedValueOnce(new Error("読めない"));
    s.changeFromCommand("typed");
    await flush();
    expect(s.getDoc()).toBe("typed");
  });

  it("最初の読み込みの中身を取った後に入力があれば、後の読み込みが失敗しても置き換えない", async () => {
    const s = setup("old");
    const first = pendingRead(s.files);
    let fail: () => void = () => undefined;
    vi.mocked(s.files.read).mockImplementationOnce(
      () => new Promise<string>((_, reject) => (fail = () => reject(new Error("読めない")))),
    );
    const sync = syncFile(s.files, "index.js", s.document);
    s.changeFromCommand("old");
    first.resolve("old");
    await flush();
    pendingWrite(s.files);
    s.setDoc("typed");
    sync.input("typed");
    fail();
    await flush();
    expect(s.document.replace).not.toHaveBeenCalled();
    expect(s.getDoc()).toBe("typed");
  });

  /** 開いた後に通知を 2 回出し、先の読み込みは成功させ、後の読み込みは失敗させる関数を返す。 */
  const reloadTwice = async () => {
    const s = await opened("v0");
    const older = pendingRead(s.files);
    let fail: () => void = () => undefined;
    vi.mocked(s.files.read).mockImplementationOnce(
      () => new Promise<string>((_, reject) => (fail = () => reject(new Error("読めない")))),
    );
    s.changeFromCommand("v1");
    s.changeFromCommand("v2");
    return { ...s, succeed: () => older.resolve("v1"), fail: () => fail() };
  };

  it.each(["先の成功が先", "後の失敗が先"])(
    "読めた後に後の読み直しだけが失敗したら、先に読めた中身を出す（%s）",
    async (order) => {
      const s = await reloadTwice();
      const steps = [s.succeed, s.fail];
      for (const step of order === "先の成功が先" ? steps : [...steps].reverse()) {
        step();
        await flush();
      }
      expect(s.getDoc()).toBe("v1");
    },
  );

  it("読めた後の読み直しの間に入力があれば、先に読めた中身を出さない", async () => {
    const s = await reloadTwice();
    s.succeed();
    await flush();
    pendingWrite(s.files);
    s.setDoc("typed");
    s.sync.input("typed");
    s.fail();
    await flush();
    expect(s.getDoc()).toBe("typed");
  });

  it("後に始めた読み込みを出した後に届いた古い成功には戻さない", async () => {
    const s = await opened("v0");
    const older = pendingRead(s.files);
    s.changeFromCommand("v1");
    s.changeFromCommand("v2");
    await flush();
    older.resolve("v1");
    await flush();
    expect(s.getDoc()).toBe("v2");
  });

  it("書き込みの途中で閉じたときは、書き込みの後に読み直さない", async () => {
    const s = await opened("");
    vi.mocked(s.files.read).mockClear();
    s.sync.input("x");
    s.sync.close();
    await flush();
    expect(s.files.read).not.toHaveBeenCalled();
  });
});
