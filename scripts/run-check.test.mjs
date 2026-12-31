import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { items, jobs } from "./check-items.mjs";
import { buildMatrix, findBase, findProblems, planCommands } from "./run-check.mjs";

const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

describe("check の項目の一覧", () => {
  it("pnpm run check は、一覧から実行するだけで、ほかの項目を足さない", () => {
    assert.equal(scripts.check, "node scripts/run-check.mjs");
  });

  it("一覧の項目は、全て package.json にある", () => {
    assert.deepEqual(
      items.filter(({ script }) => !Object.hasOwn(scripts, script)),
      [],
    );
  });

  it("一覧とジョブに食い違いが無い", () => {
    assert.deepEqual(findProblems(items, jobs), []);
  });

  it("CI の matrix のジョブを合わせると、全ての項目を実行する", () => {
    const planned = buildMatrix(jobs).flatMap(({ job, shard }) =>
      planCommands(items, jobs, job, shard || undefined, "abc").map(([, script]) => script),
    );
    assert.deepEqual(new Set(planned), new Set(items.map(({ script }) => script)));
  });

  it("CI の check:doctor は、基点を渡して実行する", () => {
    assert.deepEqual(
      planCommands(items, jobs, "static", undefined, "abc").find(
        ([, script]) => script === "check:doctor",
      ),
      ["run", "check:doctor", "--base", "abc"],
    );
  });
});

describe("findBase", () => {
  it("分岐点の SHA を返し、空の ref と無い ref は失敗にする", (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "run-check-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const git = (...args) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
        cwd,
        encoding: "utf8",
      }).trim();
    const commit = (message = "c") =>
      git("commit", "--quiet", "--allow-empty", "--no-verify", "--message", message);
    git("init", "--quiet");
    commit();
    const first = git("rev-parse", "HEAD");
    commit();

    assert.equal(findBase("HEAD^1", cwd), first);
    assert.throws(() => findBase("", cwd), /CHECK_BASE/);
    assert.throws(() => findBase(undefined, cwd), /CHECK_BASE/);
    assert.throws(() => findBase("origin/", cwd));

    const fork = git("rev-parse", "HEAD");
    git("switch", "--quiet", "--create", "other");
    commit("other");
    git("switch", "--quiet", "--create", "topic", fork);
    commit("topic");

    assert.equal(findBase("other", cwd), fork);
  });
});

describe("findProblems", () => {
  it("無いジョブを指す項目、項目の無いジョブ、無い前提の項目を返す", () => {
    const problems = findProblems([{ script: "a", job: "x" }], { y: { requires: ["b"] } });
    assert.equal(problems.length, 3);
  });
});

describe("planCommands", () => {
  const list = [
    { script: "build", job: "build" },
    { script: "e2e", job: "garden" },
    { script: "after", job: "build" },
  ];
  const map = { build: {}, garden: { requires: ["build"], shards: 2 } };

  it("ジョブの指定が無いときは、一覧の順に全て実行する", () => {
    assert.deepEqual(planCommands(list, map), [
      ["run", "build"],
      ["run", "e2e"],
      ["run", "after"],
    ]);
  });

  it("分けるジョブは、前提を全て実行してから、番号を項目に渡す", () => {
    assert.deepEqual(planCommands(list, map, "garden", "2/2"), [
      ["run", "build"],
      ["run", "e2e", "--shard=2/2", "--fully-parallel"],
    ]);
  });

  it("基点は、ジョブを指定したときに base の項目にだけ渡し、無ければ失敗にする", () => {
    const based = [
      { script: "a", job: "build", base: true },
      { script: "b", job: "build" },
    ];
    assert.deepEqual(planCommands(based, map, "build", undefined, "abc"), [
      ["run", "a", "--base", "abc"],
      ["run", "b"],
    ]);
    assert.throws(() => planCommands(based, map, "build"));
    assert.deepEqual(planCommands(based, map, undefined, undefined, "abc"), [
      ["run", "a"],
      ["run", "b"],
    ]);
  });

  it("無いジョブと、番号の有無の誤りは失敗にする", () => {
    assert.throws(() => planCommands(list, map, "none"));
    assert.throws(() => planCommands(list, map, "garden"));
    assert.throws(() => planCommands(list, map, "build", "1/2"));
  });
});

describe("buildMatrix", () => {
  it("分けるジョブは、番号ごとの要素にする", () => {
    assert.deepEqual(
      buildMatrix({ garden: { shards: 2, apm: true, playwright: "web" } }).map(
        ({ name, shard }) => [name, shard],
      ),
      [
        ["garden 1/2", "1/2"],
        ["garden 2/2", "2/2"],
      ],
    );
  });
});
