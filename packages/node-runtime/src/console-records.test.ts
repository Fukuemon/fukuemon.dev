import { afterEach, describe, expect, it, vi } from "vitest";

import {
  PREVIEW_CONSOLE_MESSAGE,
  createConsoleRecords,
  parseConsoleLine,
  parseConsoleRecord,
} from "./console-records";

const record = (args: unknown[], extra: Record<string, unknown> = {}) => ({
  level: "log",
  time: 1,
  args,
  ...extra,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** schedule に渡された関数を、テストから呼ぶ。 */
function manualFrames() {
  const queued: (() => void)[] = [];
  return {
    schedule: (run: () => void) => {
      queued.push(run);
      return () => queued.splice(queued.indexOf(run), 1);
    },
    run: () => {
      for (const run of queued.splice(0)) run();
    },
    queued,
  };
}

describe("parseConsoleRecord", () => {
  it.each([
    ["文字列", { kind: "string", value: "a" }],
    ["text", { kind: "text", value: "<div>" }],
    ["bigint", { kind: "bigint", value: "1" }],
    ["真偽値", { kind: "boolean", value: false }],
    ["null", { kind: "null" }],
    ["undefined", { kind: "undefined" }],
    ["循環", { kind: "circular" }],
    ["symbol", { kind: "symbol", description: "s" }],
    ["関数", { kind: "function", name: "f" }],
    ["配列", { kind: "array", length: 1, items: [{ kind: "null" }] }],
    [
      "要素を切った配列",
      { kind: "array", length: 150, items: [{ kind: "text", value: "…ほか 150 件" }] },
    ],
    ["Set", { kind: "set", items: [{ kind: "null" }] }],
    ["クラスのインスタンス", { kind: "object", className: "Point", entries: [] }],
    [
      "Map",
      {
        kind: "map",
        entries: [{ key: { kind: "string", value: "k" }, value: { kind: "null" } }],
      },
    ],
    ["stack の無い Error", { kind: "error", name: "Error", message: "m" }],
    ["stack のある Error", { kind: "error", name: "Error", message: "m", stack: ["at f"] }],
  ])("%sを読む", (_, value) => {
    expect(parseConsoleRecord(record([value]))?.args).toStrictEqual([value]);
  });

  it.each([
    ["NaN", Number.NaN],
    ["-0", -0],
    ["-Infinity", Number.NEGATIVE_INFINITY],
    ["1.5", 1.5],
  ])("文字で運んだ数 %s を数にする", (text, value) => {
    expect(parseConsoleRecord(record([{ kind: "number", value: text }]))?.args).toStrictEqual([
      { kind: "number", value },
    ]);
  });

  it.each([
    ["オブジェクトでない", "x"],
    ["ログレベルが知らないもの", record([], { level: "trace" })],
    ["時刻が数でない", record([], { time: "1" })],
    ["時刻が有限でない", record([], { time: Number.POSITIVE_INFINITY })],
    ["時刻が整数でない", record([], { time: 1.5 })],
    ["時刻が負", record([], { time: -1 })],
    ["時刻が今より 1 日を超えて先", record([], { time: Date.now() + 2 * 24 * 60 * 60 * 1000 })],
    ["引数が配列でない", record([], { args: {} })],
    ["引数が多すぎる", record(Array.from({ length: 102 }, () => ({ kind: "null" })))],
    ["値の種類が知らないもの", record([{ kind: "date" }])],
    ["値がオブジェクトでない", record([1])],
    ["数が数として読めない", record([{ kind: "number", value: "one" }])],
    ["真偽値が真偽値でない", record([{ kind: "boolean", value: "true" }])],
    ["文字列が長すぎる", record([{ kind: "string", value: "x".repeat(10_002) }])],
    ["配列の長さが無い", record([{ kind: "array", items: [] }])],
    ["配列の長さが数でない", record([{ kind: "array", length: "1", items: [{ kind: "null" }] }])],
    ["配列の長さが負", record([{ kind: "array", length: -1, items: [] }])],
    ["配列の長さが整数でない", record([{ kind: "array", length: 1.5, items: [{ kind: "null" }] }])],
    [
      "配列の長さが要素の数より短い",
      record([{ kind: "array", length: 1, items: [{ kind: "null" }, { kind: "null" }] }]),
    ],
    ["配列の長さが上限を超える", record([{ kind: "array", length: 2 ** 32, items: [] }])],
    ["配列の items が配列でない", record([{ kind: "array", length: 0, items: {} }])],
    ["オブジェクトの項目が配列でない", record([{ kind: "object", entries: {} }])],
    ["オブジェクトの項目がオブジェクトでない", record([{ kind: "object", entries: [1] }])],
    ["Map の項目が配列でない", record([{ kind: "map", entries: {} }])],
    ["Map の項目がオブジェクトでない", record([{ kind: "map", entries: [1] }])],
    [
      "stack が長すぎる",
      record([{ kind: "error", name: "E", message: "", stack: Array(31).fill("at") }]),
    ],
    ["stack が配列でない", record([{ kind: "error", name: "E", message: "", stack: "at" }])],
    ["数が空の文字", record([{ kind: "number", value: "" }])],
    ["数が 16 進数の文字", record([{ kind: "number", value: "0x10" }])],
    ["bigint が数字でない", record([{ kind: "bigint", value: "abc" }])],
    [
      "1 つの入れ子の要素が多すぎる",
      record([{ kind: "array", length: 102, items: Array(102).fill({ kind: "null" }) }]),
    ],
    [
      "穴のある配列",
      record([{ kind: "array", length: 3, items: Object.assign([], { length: 3 }) }]),
    ],
    [
      "文字数の合計が多すぎる",
      record(Array.from({ length: 60 }, () => ({ kind: "string", value: "x".repeat(10_000) }))),
    ],
  ])("%sときは、記録を捨てる", (_, value) => {
    expect(parseConsoleRecord(value)).toBeUndefined();
  });

  it("深すぎる入れ子は、記録を捨てる", () => {
    let value: unknown = { kind: "null" };
    for (let depth = 0; depth < 10; depth += 1)
      value = { kind: "array", length: 1, items: [value] };
    expect(parseConsoleRecord(record([value]))).toBeUndefined();
  });

  it("値の数が上限を超えたら、記録を捨てる", () => {
    // 1 つの入れ子の要素の上限で捨てないよう、71 個の要素の配列を 30 個並べ、値の数だけで上限を超える
    const inner = {
      kind: "array",
      length: 71,
      items: Array.from({ length: 71 }, () => ({ kind: "null" })),
    };
    const items = Array.from({ length: 30 }, () => inner);
    expect(parseConsoleRecord(record([{ kind: "array", length: 30, items }]))).toBeUndefined();
  });
});

describe("parseConsoleLine", () => {
  it("JSON として読めない行は捨てる", () => {
    expect(parseConsoleLine("{")).toBeUndefined();
  });

  it("記録の行を読む", () => {
    expect(parseConsoleLine(JSON.stringify(record([{ kind: "null" }])))).toStrictEqual({
      level: "log",
      time: 1,
      args: [{ kind: "null" }],
    });
  });
});

describe("createConsoleRecords", () => {
  const line = (value: string) => JSON.stringify(record([{ kind: "string", value }]));

  /** 2 件の記録を受けた後、描画の前と後の store と、通知の回数を返す。 */
  const acceptTwo = () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ schedule: frames.schedule });
    let notified = 0;
    records.store.subscribe(() => (notified += 1));
    records.acceptLine(line("a"), { name: "サーバー" });
    records.acceptLine(line("b"), { name: "サーバー" });
    const before = records.store.getSnapshot();
    const scheduled = frames.queued.length;
    frames.run();
    return { before, scheduled, notified, after: records.store.getSnapshot() };
  };

  it("届いた記録を、描画の 1 回分ずつまとめて store に入れる", () => {
    const { before, scheduled, notified } = acceptTwo();
    expect({ before, scheduled, notified }).toStrictEqual({
      before: [],
      scheduled: 1,
      notified: 1,
    });
  });

  it("記録に、届いた順の ID と、出力元のプロセスの名前を付ける", () => {
    expect(acceptTwo().after).toStrictEqual([
      {
        id: "1",
        source: { kind: "process", name: "サーバー" },
        level: "log",
        time: 1,
        args: [{ kind: "string", value: "a" }],
      },
      {
        id: "2",
        source: { kind: "process", name: "サーバー" },
        level: "log",
        time: 1,
        args: [{ kind: "string", value: "b" }],
      },
    ]);
  });

  it("上限を超えたら、古いものから捨てる", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ max: 2, schedule: frames.schedule });
    records.acceptLine(line("a"), { name: "p" });
    frames.run();
    for (const value of ["b", "c", "d"]) records.acceptLine(line(value), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot().map((item) => item.id)).toStrictEqual(["3", "4"]);
  });

  it("描画の前に溜めた記録を途中で切っても、新しいものから上限の数だけを残す", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ max: 2, schedule: frames.schedule });
    for (const value of ["a", "b", "c", "d", "e"]) records.acceptLine(line(value), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot().map((item) => item.id)).toStrictEqual(["4", "5"]);
  });

  it("捨てた記録が上限の数を超えて溜まっても、新しいものから上限の数だけを残す", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ max: 2, schedule: frames.schedule });
    for (let index = 0; index < 10; index += 1) records.acceptLine(line("x"), { name: "p" });
    frames.run();
    records.acceptLine(line("y"), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot().map((item) => item.id)).toStrictEqual(["10", "11"]);
  });

  // 1 件の重さは、文字数に、値の数の 8 倍を足したものである。line("aa") は 2 字と値 1 個で 10 になる
  it("重さの合計が上限を超えたら、store に入れた記録と溜めた記録を合わせて、古いものから捨てる", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ maxWeight: 25, schedule: frames.schedule });
    records.acceptLine(line("aa"), { name: "p" });
    frames.run();
    for (const value of ["bb", "cc"]) records.acceptLine(line(value), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot().map((item) => item.id)).toStrictEqual(["2", "3"]);
  });

  it("文字を持たない値も重さに数え、上限を超えたら古いものから捨てる", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ maxWeight: 30, schedule: frames.schedule });
    records.acceptLine(
      JSON.stringify(record([{ kind: "null" }, { kind: "null" }, { kind: "null" }])),
      {
        name: "p",
      },
    );
    records.acceptLine(line("a"), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot().map((item) => item.id)).toStrictEqual(["2"]);
  });

  it("Error のスタックの行も、値と同じ重さに数える", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ maxWeight: 30, schedule: frames.schedule });
    const error = { kind: "error", name: "", message: "", stack: ["", ""] };
    records.acceptLine(JSON.stringify(record([error])), { name: "p" });
    records.acceptLine(line("a"), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot().map((item) => item.id)).toStrictEqual(["2"]);
  });

  it("1 件で重さの合計の上限を超えても、最新の 1 件は残す", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ maxWeight: 3, schedule: frames.schedule });
    for (const value of ["a", "long"]) records.acceptLine(line(value), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot().map((item) => item.id)).toStrictEqual(["2"]);
  });

  it("error の累計は、記録を store に入れる前に増え、上限で記録を捨てても減らない", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ max: 2, schedule: frames.schedule });
    records.acceptLine(JSON.stringify(record([], { level: "error" })), { name: "p" });
    for (const value of ["a", "b", "c"]) records.acceptLine(line(value), { name: "p" });
    expect([records.errors.getSnapshot(), records.store.getSnapshot()]).toStrictEqual([1, []]);
    frames.run();
    expect([records.errors.getSnapshot(), records.store.getSnapshot().length]).toStrictEqual([
      1, 2,
    ]);
  });

  it("形に合わない行は、store に入れない", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ schedule: frames.schedule });
    records.acceptLine("{", { name: "p" });
    expect(frames.queued).toHaveLength(0);
  });

  it("プレビューのメッセージを、ポートを出力元にして入れる", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ schedule: frames.schedule });
    records.acceptPreviewMessage({ type: PREVIEW_CONSOLE_MESSAGE, ...record([]) }, 3000);
    frames.run();
    expect(records.store.getSnapshot()[0]?.source).toStrictEqual({ kind: "preview", port: 3000 });
  });

  it.each([
    ["type の違うメッセージ", { type: "other", ...record([]) }],
    ["オブジェクトでないメッセージ", "x"],
  ])("%sは入れない", (_, message) => {
    const frames = manualFrames();
    const records = createConsoleRecords({ schedule: frames.schedule });
    records.acceptPreviewMessage(message, 3000);
    expect(frames.queued).toHaveLength(0);
  });

  it("dispose の後は、まとめていた記録を入れず、新しい記録も受けない", () => {
    const frames = manualFrames();
    const records = createConsoleRecords({ schedule: frames.schedule });
    records.acceptLine(line("a"), { name: "p" });
    records.dispose();
    records.acceptLine(line("b"), { name: "p" });
    frames.run();
    expect(records.store.getSnapshot()).toStrictEqual([]);
  });

  it("requestAnimationFrame があるときは、次の描画の前に入れる", () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => callbacks.push(run));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    const records = createConsoleRecords();
    records.acceptLine(line("a"), { name: "p" });
    for (const run of callbacks) run(0);
    expect(records.store.getSnapshot()).toHaveLength(1);
  });

  it("dispose は、待っている requestAnimationFrame を取り消す", () => {
    const canceled: number[] = [];
    vi.stubGlobal("requestAnimationFrame", () => 7);
    vi.stubGlobal("cancelAnimationFrame", (id: number) => canceled.push(id));
    const records = createConsoleRecords();
    records.acceptLine(line("a"), { name: "p" });
    records.dispose();
    expect(canceled).toStrictEqual([7]);
  });

  it("requestAnimationFrame が無いときは、タイマーで入れる", async () => {
    const records = createConsoleRecords();
    records.acceptLine(line("a"), { name: "p" });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(records.store.getSnapshot()).toHaveLength(1);
  });
});
