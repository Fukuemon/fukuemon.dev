import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";

import { sha256Hex } from "./unkernel-images.mts";
import { readOverrides, supplementEvidence } from "./unkernel-overrides.mts";
import {
  buildSourceTar,
  buildTar,
  readSources,
  renderNoticeFile,
  sourcePath,
  sourceUrl,
} from "./unkernel-sources.mts";

const groups = readSources(join(import.meta.dirname, "unkernel-sources.json"));
const overrides = readOverrides(join(import.meta.dirname, "unkernel-license-overrides"));
const VERSION = "0.3.0-261211-8c60aa6";
/** 代表のファイルの表示を載せる部品の purl。 */
const REPRESENTATIVE = [...overrides.values()].filter((o) => o.representative).map((o) => o.purl);

const component = (purl) => ({
  origin: purl.startsWith("pkg:apk/") ? "alpine" : "kernel",
  name: purl,
  version: "1",
  license: "GPL-2.0-only",
  sources: ["https://example.com/"],
  purl,
});

const notice = (purls, unkernelVersion = VERSION) => {
  const components = purls.map(component);
  return renderNoticeFile(
    { title: "t", id: "i", sourceNotes: [] },
    components,
    supplementEvidence(components, new Map(), overrides, unkernelVersion),
    new Map([["GPL-2.0-only", "text"]]),
    { groups, unkernelVersion },
  );
};

const links = (text) => new Set(text.match(/(?<=\]\()\/images\/sources\/[^)]+/g));

void describe("控えの一覧", () => {
  void test("10 組の全部の入手先の URL が決まり、SHA-256 の形である", () => {
    assert.equal(groups.length, 10);
    for (const group of groups)
      for (const file of group.files) {
        assert.match(sourceUrl(group, file), /^https:\/\//);
        assert.match(file.sha256, /^[0-9a-f]{64}$/);
      }
  });

  void test("NOTICE.md のリンクは、配る控えの一覧と一致する", () => {
    const result = notice([...new Set(groups.flatMap((group) => group.purls))]);
    assert.equal(result.ok, true);
    assert.deepEqual(
      links(result.value),
      new Set(groups.map((group) => `/images/${sourcePath(group)}`)),
    );
  });

  void test("ほかの unkernel のカーネルの部品には、控えを当てない", () => {
    const result = notice(["pkg:generic/linux@7.3"], "0.3.0-test");
    assert.equal(result.ok, true);
    assert.doesNotMatch(result.value, /## ソースの控え/);
  });

  void test("代表のファイルの表示は、取得元と控えのリンクと一緒に載せる", () => {
    assert.equal(REPRESENTATIVE.length, 9);
    for (const purl of REPRESENTATIVE) {
      const result = notice([purl]);
      assert.equal(result.ok, true);
      assert.match(result.value, /著作権表示（一部のファイルの表示。取得元: .+ の `.+`）:\n {2}- /);
      assert.match(result.value, /全ての著作権表示は、ソースの控えにある: \[\/images\/sources\//);
    }
  });
});

void describe("tar", () => {
  const long = `top/aports/${"a".repeat(95)}`;
  const entries = [
    { name: "top/b", bytes: Buffer.from("b".repeat(600)) },
    { name: long, bytes: Buffer.from("a") },
  ];

  void test("渡す順に依らず同じバイト列になり、時刻と所有者は 0 になる", () => {
    const tar = buildTar(entries);
    assert.deepEqual(tar, buildTar([...entries].reverse()));
    assert.equal(tar.subarray(108, 124).toString(), "0000000\0".repeat(2));
    assert.equal(tar.subarray(136, 148).toString(), "00000000000\0");
  });

  void test("tar コマンドで、長い名前を含めて展開できる", () => {
    const dir = mkdtempSync(join(tmpdir(), "unkernel-sources-"));
    try {
      writeFileSync(join(dir, "a.tar"), buildTar(entries));
      mkdirSync(join(dir, "out"));
      execFileSync("tar", ["-xf", join(dir, "a.tar"), "-C", join(dir, "out")]);
      for (const { name, bytes } of entries)
        assert.deepEqual(readFileSync(join(dir, "out", name)), bytes);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  void test("SHA-256 が一覧と合わないファイルは失敗する", () => {
    assert.throws(() => buildSourceTar(groups[0], () => Buffer.from("x")), /SHA-256 が合わない/);
  });

  void test("CLI は手元のファイルから tar を作り、一覧と合わないと失敗する", () => {
    const dir = mkdtempSync(join(tmpdir(), "unkernel-sources-"));
    try {
      for (const group of groups)
        for (const file of group.files) {
          const target = join(dir, group.name, file.path);
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, "x");
        }
      assert.notEqual(sha256Hex(Buffer.from("x")), groups[0].files[0].sha256);
      assert.throws(
        () =>
          execFileSync(
            process.execPath,
            [
              join(import.meta.dirname, "build-unkernel-sources.mts"),
              "--out",
              join(dir, "out"),
              "--sources-dir",
              dir,
            ],
            { stdio: "pipe" },
          ),
        /SHA-256 が合わない/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
