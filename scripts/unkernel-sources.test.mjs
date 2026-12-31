import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";

import { parseNpmLock, sha256Hex } from "./unkernel-images.mts";
import { listUnkernelMaterials } from "./unkernel-materials.mts";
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
/** 配信中の SBOM にある GPL と LGPL の部品の purl。 */
const COPYLEFT_PURLS = [
  "pkg:apk/alpine/alpine-baselayout-data@3.7.2-r1?arch=aarch64",
  "pkg:apk/alpine/alpine-baselayout@3.7.2-r1?arch=aarch64",
  "pkg:apk/alpine/apk-tools@3.0.9-r0?arch=aarch64",
  "pkg:apk/alpine/busybox-binsh@1.37.0-r31?arch=aarch64",
  "pkg:apk/alpine/busybox@1.37.0-r31?arch=aarch64",
  "pkg:apk/alpine/libapk@3.0.9-r0?arch=aarch64",
  "pkg:apk/alpine/libgcc@15.2.0-r5?arch=aarch64",
  "pkg:apk/alpine/libstdc++@15.2.0-r5?arch=aarch64",
  "pkg:apk/alpine/musl-utils@1.2.6-r3?arch=aarch64",
  "pkg:apk/alpine/scanelf@1.3.9-r1?arch=aarch64",
  "pkg:apk/alpine/ssl_client@1.37.0-r31?arch=aarch64",
  "pkg:apk/alpine/zstd-libs@1.6.0-r1?arch=aarch64",
  "pkg:generic/busybox@1.37.0",
  "pkg:generic/linux@7.3",
  "pkg:github/pithings/unkernel@v0.3.0-261211-8c60aa6",
];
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

  void test("ほかの unkernel のカーネルの部品には、控えを当てず、失敗する", () => {
    const result = notice(["pkg:generic/linux@7.3"], "0.3.0-test");
    assert.equal(result.ok, false);
    assert.match(result.error, /linux@7\.3 1: ソースの控えがない/);
  });

  void test("GPL と LGPL の 15 件は、全て控えの組がある", () => {
    assert.equal(COPYLEFT_PURLS.length, 15);
    const result = notice(COPYLEFT_PURLS);
    assert.equal(result.ok, true, result.error);
  });

  void test("控えの組が無い部品は、GPL と LGPL だけが失敗する", () => {
    const render = (license) =>
      renderNoticeFile(
        { title: "t", id: "i", sourceNotes: [] },
        [{ ...component("pkg:apk/alpine/none@1"), license }],
        new Map(),
        new Map([[license, "text"]]),
        { groups, unkernelVersion: VERSION },
      );
    for (const license of ["GPL-2.0-only", "LGPL-2.1-or-later"])
      assert.equal(render(license).ok, false, license);
    assert.equal(render("MPL-2.0").ok, true);
  });

  void test("代表でない表示の取得元のファイルがあれば、載せる", () => {
    const components = ["libcrypto3", "libssl3"].map((name) => ({
      ...component(`pkg:apk/alpine/${name}@3.5.9-r0?arch=aarch64`),
      license: "Apache-2.0",
    }));
    const result = renderNoticeFile(
      { title: "t", id: "i", sourceNotes: [] },
      components,
      supplementEvidence(components, new Map(), overrides, VERSION),
      new Map(),
      { groups, unkernelVersion: VERSION },
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(
      result.value.match(/- 著作権表示の取得元: openssl-3\.5\.9 \(.+\) の `README\.md`/g)?.length,
      2,
    );
  });

  void test("tarball にソースが無い部品は、版が合うときだけ、上流のタグを先頭の案内の次に載せる", () => {
    const render = (version) => {
      const components = ["lightningcss", "lightningcss-linux-arm64-musl"].map((name) => ({
        origin: "npm",
        name,
        version,
        license: "MPL-2.0",
        sources: ["https://example.com/"],
        purl: `pkg:npm/${name}@${version}`,
      }));
      const result = renderNoticeFile(
        { title: "t", id: "i", sourceNotes: ["first", "last"] },
        components,
        supplementEvidence(components, new Map(), overrides, VERSION),
        new Map([["MPL-2.0", "text"]]),
        { groups, unkernelVersion: VERSION },
      );
      assert.equal(result.ok, true, result.error);
      return result.value;
    };
    const repository = "https://github.com/parcel-bundler/lightningcss";
    assert.ok(
      render("1.33.0").includes(
        `- first\n- lightningcss 1.33.0、lightningcss-linux-arm64-musl 1.33.0 の npm の tarball には、コンパイル前のソースが無い。ソースは上流のリポジトリ <${repository}> のタグ [v1.33.0](${repository}/tree/v1.33.0)（コミット \`c6a0c3cebf3395635e61075d2c81a96a710d4910\`）にある。\n- last\n`,
      ),
    );
    assert.ok(!render("1.34.0").includes(repository));
  });

  void test("教材の lock にある lightningcss の版は、overrides.json に上流のタグがある", () => {
    const missing = listUnkernelMaterials().flatMap(({ lockPath }) => {
      const text = readFileSync(join(import.meta.dirname, "..", lockPath), "utf8");
      const lock = parseNpmLock(text, { allowNoDependencies: true });
      assert.equal(lock.ok, true, lock.error);
      return lock.value
        .filter((c) => /^lightningcss(-linux-arm64-musl)?$/.test(c.name))
        .filter((c) => overrides.get(c.purl)?.upstreamSource?.tag !== `v${c.version}`)
        .map(
          (c) =>
            `${lockPath} の ${c.name} ${c.version}: scripts/unkernel-license-overrides/overrides.json の purl を ${c.purl} に、upstreamSource の tag と commit（上流のリンク）を v${c.version} のものに替える`,
        );
    });
    assert.deepEqual(missing, [], missing.join("\n"));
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
