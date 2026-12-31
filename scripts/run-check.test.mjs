import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { items, jobs } from "./check-items.mjs";
import { buildMatrix, findProblems, planCommands } from "./run-check.mjs";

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
      planCommands(items, jobs, job, shard || undefined).map(([, script]) => script),
    );
    assert.deepEqual(new Set(planned), new Set(items.map(({ script }) => script)));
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
