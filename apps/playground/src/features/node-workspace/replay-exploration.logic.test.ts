/**
 * 起動し直しで操作を重ねる処理を、実行環境の中身と、読み込んだ表を別に持って全探索する。
 * 操作ごとに、呼ぶ、実行環境に反映する、完了する、の 3 つの時点を分け、呼ぶ前に editRefusalOf で断る。
 * 中身は全て違う値にし、ファイルごとに最後の中身が、重ねた結果に残ることを確かめる。置き場所の違いと、消したファイルの復活は見ない。
 * 同じパスの書き込みは前の書き込みの完了を待ち、完了した名前の変更と削除の元の名前には、画面から書けない。
 * 作成が書くのは空文字だけなので、作成の中身だけが消える並びは免除する。
 */
import { describe, expect, it } from "vitest";

import {
  type DraftEdit,
  type DraftEditTiming,
  type RecordedDraftEdit,
  createDraftTable,
  editRefusalOf,
  replayDraftEdits,
} from "./draft-table.logic";

type Files = Readonly<Record<string, string>>;
type Runtime = { files: Files; dirs: readonly string[] };

/** status は 0 が未反映、1 が反映済み、2 が完了である。 */
type Op = {
  edit: DraftEdit;
  isNew: boolean;
  status: 0 | 1 | 2;
  failed: boolean;
  timing?: DraftEditTiming;
  object?: string;
  previous?: string | null;
  removed?: Readonly<Record<string, string>>;
};

/** phase は 0 が読み込みの前、1 が読み込みの途中、2 が読み込みの後である。 */
type State = {
  phase: 0 | 1 | 2;
  runtime: Runtime;
  table: Files;
  ops: readonly Op[];
  latest: Readonly<Record<string, string | null>>;
  owner: Readonly<Record<string, string>>;
  stale: Readonly<Record<string, string>>;
  erased: Readonly<Record<string, number>>;
};

type Layout = { files: Files; dirs: readonly string[]; paths: readonly string[] };

const LAYOUTS = {
  flat: { files: { a: "init-a", b: "init-b" }, dirs: [], paths: ["a", "b", "t"] },
  nested: {
    files: { "a/x": "init-ax", "b/x": "init-bx" },
    dirs: ["a", "b"],
    paths: ["a", "a/x", "b", "b/x", "t"],
  },
  mixed: {
    files: { "d/x": "init-dx", c: "init-c" },
    dirs: ["d"],
    paths: ["d", "d/x", "d/y", "c", "t"],
  },
} satisfies Record<string, Layout>;

const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const has = (runtime: Runtime, path: string) =>
  Object.hasOwn(runtime.files, path) || runtime.dirs.includes(path);
const parentIsDir = (runtime: Runtime, path: string) =>
  parentOf(path) === "" || runtime.dirs.includes(parentOf(path));

/** 実行環境のコマンド（cat >、mkdir -p、mv、rm -rf）の結果。失敗は undefined。 */
const run = (runtime: Runtime, edit: DraftEdit): Runtime | undefined => {
  switch (edit.kind) {
    case "write":
      if (runtime.dirs.includes(edit.path) || !parentIsDir(runtime, edit.path)) return undefined;
      return { files: { ...runtime.files, [edit.path]: edit.contents }, dirs: runtime.dirs };
    case "create-directory":
      if (Object.hasOwn(runtime.files, edit.path) || !parentIsDir(runtime, edit.path)) {
        return undefined;
      }
      return has(runtime, edit.path)
        ? runtime
        : { files: runtime.files, dirs: [...runtime.dirs, edit.path].sort() };
    case "remove":
      return {
        files: Object.fromEntries(
          Object.entries(runtime.files).filter(([path]) => !within(path, edit.path)),
        ),
        dirs: runtime.dirs.filter((path) => !within(path, edit.path)),
      };
    case "rename": {
      const { from } = edit;
      if (!has(runtime, from) || !parentIsDir(runtime, edit.to)) return undefined;
      const to = runtime.dirs.includes(edit.to)
        ? `${edit.to}/${from.slice(from.lastIndexOf("/") + 1)}`
        : edit.to;
      if (within(to, from)) return undefined;
      if (runtime.dirs.includes(from) && Object.hasOwn(runtime.files, to)) return undefined;
      if (runtime.dirs.includes(to)) return undefined;
      const move = (path: string) => (within(path, from) ? to + path.slice(from.length) : path);
      const entries = Object.entries(runtime.files);
      return {
        files: Object.fromEntries([
          ...entries.filter(([path]) => !within(path, from)),
          ...entries
            .filter(([path]) => within(path, from))
            .map(([path, contents]) => [move(path), contents] as const),
        ]),
        dirs: runtime.dirs.map(move).sort(),
      };
    }
  }
};

const isRefused = (state: State, edit: DraftEdit, isNewFile: boolean): boolean => {
  const previous = state.ops
    .filter((op) => !(op.status === 2 && op.failed))
    .map((op) => ({
      edit: op.edit,
      isNewFile: op.isNew,
      timing: op.status === 2 && op.timing ? op.timing : ("pending" as const),
    }));
  return editRefusalOf(previous, { edit, isNewFile }, state.phase !== 0) !== undefined;
};

const recorded = (ops: readonly Op[]): RecordedDraftEdit[] => {
  const result: RecordedDraftEdit[] = [];
  let active = false;
  for (const op of ops) {
    if (op.failed && op.status === 2) continue;
    const timing = op.status === 2 && op.timing ? op.timing : "pending";
    if (!active && timing === "before-read") continue;
    active = true;
    result.push({ edit: op.edit, timing });
  }
  return result;
};

/** 名前が無くなる項目を開いているタブ。ツリーに出るまでの間だけ、前の名前で書ける。 */
const staleFor = (state: State, base: string): Record<string, string> => {
  const stale = { ...state.stale };
  for (const [path, contents] of Object.entries(state.runtime.files)) {
    const object = state.owner[contents];
    if (object !== undefined && within(path, base)) stale[path] = object;
  }
  return stale;
};

/**
 * 長さ maxLength までの全ての並びを調べ、件数を返す。first は、最初の操作の候補の番号で、分割して実行するために使う。
 * afterRemove（削除を頼んだ後の入力を、その削除が実行環境で消した）、emptyOnly（作成が書いた空の中身だけが消えた）、
 * failedInput（失敗して完了した入力は、残す対象から外した）は、設計で免除した 3 つの条件を使った件数である。
 */
const explore = (layout: Layout, maxLength: number, first: number) => {
  const counts = { checks: 0, afterRemove: 0, emptyOnly: 0, failedInput: 0 };
  const faults: string[] = [];
  let firstCandidates = 0;
  const seen = new Set<string>();
  const replayed = new Map<string, readonly string[]>();

  const keptAfterReplay = (state: State): readonly string[] => {
    const edits = recorded(state.ops);
    const key = JSON.stringify([state.table, edits]);
    const cached = replayed.get(key);
    if (cached) return cached;
    const kept = Object.values(replayDraftEdits(createDraftTable(state.table), edits).files);
    replayed.set(key, kept);
    return kept;
  };

  const verify = (state: State) => {
    counts.checks += 1;
    if (state.ops.some((op) => op.edit.kind === "write" && op.failed && op.status === 2)) {
      counts.failedInput += 1;
    }
    const kept = keptAfterReplay(state);
    for (const content of Object.values(state.latest)) {
      if (content === null || kept.includes(content)) continue;
      if (
        state.ops.some((op) => op.isNew && op.edit.kind === "write" && op.edit.contents === content)
      ) {
        counts.emptyOnly += 1;
        continue;
      }
      const eraser = state.erased[content];
      if (eraser !== undefined && state.ops[eraser]?.edit.kind === "remove") {
        counts.afterRemove += 1;
        continue;
      }
      if (faults.length < 5) {
        faults.push(JSON.stringify({ ops: state.ops, table: state.table, lost: content }));
      }
    }
  };

  const visit = (state: State): void => {
    const key = JSON.stringify([
      state.phase,
      state.runtime,
      state.table,
      state.ops.map((op) => [op.edit, op.isNew, op.status, op.failed, op.timing]),
      state.latest,
      state.owner,
      state.stale,
      state.erased,
    ]);
    if (seen.has(key)) return;
    seen.add(key);
    if (state.phase === 2) verify(state);

    if (state.phase === 0) visit({ ...state, phase: 1 });
    if (state.phase === 1) visit({ ...state, phase: 2, table: state.runtime.files });

    state.ops.forEach((op, index) => {
      if (op.status !== 2) advance(state, op, index);
    });

    if (state.ops.length >= maxLength) return;
    const candidates = layout.paths.flatMap((path) => [
      ...createsAndInputs(state, path),
      ...removeAndRenames(state, path),
    ]);
    if (state.ops.length === 0) firstCandidates = candidates.length;
    for (const [index, { edit, op = {}, rest = {} }] of candidates.entries()) {
      if (state.ops.length === 0 && index !== first) continue;
      const isNew = op.isNew ?? false;
      if (isRefused(state, edit, isNew)) continue;
      visit({
        ...state,
        ...rest,
        ops: [...state.ops, { edit, status: 0, failed: false, ...op, isNew }],
      });
    }
  };

  /** 1 件の操作を、実行環境に反映するか、完了させる。 */
  const advance = (state: State, op: Op, index: number) => {
    const replace = (next: Op, rest: Partial<State> = {}) =>
      visit({ ...state, ...rest, ops: state.ops.map((o, i) => (i === index ? next : o)) });
    const { edit } = op;
    if (op.status === 0) {
      const waiting = state.ops.some(
        (o, i) =>
          i < index &&
          o.status !== 2 &&
          o.edit.kind === "write" &&
          edit.kind === "write" &&
          o.edit.path === edit.path,
      );
      if (waiting) return;
      const runtime = run(state.runtime, edit);
      if (!runtime) return replace({ ...op, status: 1, failed: true });
      const erased = { ...state.erased };
      const left = new Set(Object.values(runtime.files));
      for (const content of Object.values(state.runtime.files)) {
        if (!left.has(content)) erased[content] = index;
      }
      return replace({ ...op, status: 1 }, { runtime, erased });
    }
    const timing = state.phase === 0 ? "before-read" : "during-read";
    const gone =
      edit.kind === "rename" ? edit.from : edit.kind === "remove" ? edit.path : undefined;
    const stale = Object.fromEntries(
      Object.entries(state.stale).filter(([path]) => gone === undefined || !within(path, gone)),
    );
    const done: Op = { ...op, status: 2, timing };
    if (!op.failed) return replace(done, { stale });
    const latest = { ...state.latest };
    if (edit.kind === "write" && op.object !== undefined) {
      const failedWrites = state.ops.filter((o) => o.failed && o.status === 2);
      const lost = new Set(
        [edit, ...failedWrites.map((o) => o.edit)].map((e) =>
          e.kind === "write" ? e.contents : undefined,
        ),
      );
      let current = latest[op.object];
      while (typeof current === "string" && lost.has(current)) {
        const content = current;
        current = state.ops.find(
          (o) => o.edit.kind === "write" && o.edit.contents === content,
        )?.previous;
        latest[op.object] = current ?? null;
      }
    }
    for (const [object, content] of Object.entries(op.removed ?? {})) {
      if (latest[object] === null) latest[object] = content;
    }
    return replace(done, { latest, stale });
  };

  type Candidate = {
    edit: DraftEdit;
    op?: Partial<Op> & { isNew?: boolean };
    rest?: Partial<State>;
  };

  /** パスへの、新しいファイルの作成、ディレクトリの作成、エディタの入力の候補。 */
  const createsAndInputs = (state: State, path: string): Candidate[] => {
    const found: Candidate[] = [];
    const step = state.ops.length + 1;
    const contents = `v${step}`;
    const exists = has(state.runtime, path);
    if (!exists && parentIsDir(state.runtime, path)) {
      const object = `obj${step}`;
      found.push(
        {
          edit: { kind: "write", path, contents },
          op: { isNew: true, object, previous: null },
          rest: {
            latest: { ...state.latest, [object]: contents },
            owner: { ...state.owner, [contents]: object },
          },
        },
        { edit: { kind: "create-directory", path } },
      );
    }
    const content = state.runtime.files[path];
    const object =
      content !== undefined ? state.owner[content] : exists ? undefined : state.stale[path];
    if (object !== undefined) {
      found.push({
        edit: { kind: "write", path, contents },
        op: { object, previous: state.latest[object] ?? null },
        rest: {
          latest: { ...state.latest, [object]: contents },
          owner: { ...state.owner, [contents]: object },
        },
      });
    }
    return found;
  };

  /** 今ある名前の削除と名前の変更の候補。 */
  const removeAndRenames = (state: State, path: string): Candidate[] => {
    if (!has(state.runtime, path)) return [];
    const found: Candidate[] = [];
    const latest = { ...state.latest };
    const removed: Record<string, string> = {};
    const drop = (target: string | undefined) => {
      if (target === undefined) return;
      const current = latest[target];
      if (typeof current !== "string") return;
      removed[target] = current;
      latest[target] = null;
    };
    for (const [p, c] of Object.entries(state.runtime.files)) {
      if (within(p, path)) drop(state.owner[c]);
    }
    for (const op of state.ops) {
      if (
        op.edit.kind === "write" &&
        (op.status === 0 || op.failed) &&
        op.status !== 2 &&
        within(op.edit.path, path)
      ) {
        drop(op.object);
      }
    }
    found.push({
      edit: { kind: "remove", path },
      op: { removed },
      rest: { latest, stale: staleFor(state, path) },
    });
    for (const to of layout.paths) {
      if (
        to === path ||
        has(state.runtime, to) ||
        !parentIsDir(state.runtime, to) ||
        within(to, path)
      ) {
        continue;
      }
      found.push({
        edit: { kind: "rename", from: path, to },
        rest: { stale: staleFor(state, path) },
      });
    }
    return found;
  };

  const entries = Object.entries(layout.files);
  visit({
    phase: 0,
    runtime: { files: layout.files, dirs: layout.dirs },
    table: {},
    ops: [],
    latest: Object.fromEntries(entries.map(([path, contents]) => [`init:${path}`, contents])),
    owner: Object.fromEntries(entries.map(([path, contents]) => [contents, `init:${path}`])),
    stale: {},
    erased: {},
  });
  return { counts, faults, firstCandidates };
};

/**
 * 配置ごとの、最初の操作の候補ごとの件数。並びは [確かめた件数, afterRemove, emptyOnly, failedInput] である。
 * 操作か断る条件を変えると件数が変わる。
 */
const EXPECTED = {
  flat: [
    [12339, 39, 0, 0],
    [9726, 298, 0, 0],
    [5263, 21, 0, 0],
    [12339, 39, 0, 0],
    [9726, 298, 0, 0],
    [5263, 21, 0, 0],
    [6692, 39, 0, 0],
    [2943, 24, 0, 0],
  ],
  nested: [
    [14003, 454, 0, 1101],
    [5468, 36, 0, 495],
    [25745, 78, 0, 1602],
    [15749, 464, 0, 282],
    [7976, 39, 0, 124],
    [14003, 454, 0, 1101],
    [5468, 36, 0, 495],
    [25745, 78, 0, 1602],
    [15749, 464, 0, 282],
    [7976, 39, 0, 124],
    [12288, 75, 0, 192],
    [6011, 48, 0, 128],
  ],
  mixed: [
    [9129, 304, 0, 607],
    [5568, 18, 0, 739],
    [35061, 42, 0, 1386],
    [19764, 410, 0, 48],
    [14710, 24, 0, 72],
    [14011, 21, 0, 18],
    [25905, 67, 12, 1348],
    [8667, 27, 0, 32],
    [35468, 75, 0, 402],
    [25313, 544, 0, 434],
    [14943, 27, 0, 96],
    [16448, 39, 0, 176],
    [21697, 57, 0, 144],
    [9495, 36, 0, 96],
  ],
} satisfies Record<keyof typeof LAYOUTS, readonly (readonly number[])[]>;

describe("起動し直しの全探索（実行環境と読み込んだ表を別に持つ、長さ 3）", () => {
  it.each(
    (["flat", "nested", "mixed"] as const).flatMap((name) =>
      EXPECTED[name].map((expected, first) => ({ name, first, expected })),
    ),
  )("$name の最初の操作 $first から、入力が消える並びは無い", ({ name, first, expected }) => {
    const { counts, faults, firstCandidates } = explore(LAYOUTS[name], 3, first);
    expect(faults).toStrictEqual([]);
    expect(firstCandidates).toBe(EXPECTED[name].length);
    expect([counts.checks, counts.afterRemove, counts.emptyOnly, counts.failedInput]).toStrictEqual(
      expected,
    );
  });
});
