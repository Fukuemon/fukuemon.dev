import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { pinAports, readOverrides, supplementEvidence } from "./unkernel-overrides.mts";
import { readSources } from "./unkernel-sources.mts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { brotliDecompressSync } from "node:zlib";
import {
  buildSbom,
  CDX_REFERENCE_TYPES,
  computeNmId,
  computeOsId,
  hasGpl2Only,
  isCopyleft,
  isSpdxExpression,
  normalizeLicense,
  parseApkInstalled,
  parseNpmLock,
  parseUnkernelThirdParty,
  renderNotice,
  resolveImagePaths,
  validateComponents,
} from "./unkernel-images.mts";
import {
  extractCopyrights,
  htmlToText,
  markdownPreamble,
  renderLicenseSections,
} from "./unkernel-licenses.mts";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

const APK = [
  "C:Q1abc",
  "P:busybox",
  "V:1.37.0-r20",
  "A:aarch64",
  "L:GPL-2.0-only",
  "U:https://busybox.net/",
  "o:busybox",
  "c:deadbeef",
  "",
  "P:nodejs",
  "V:24.13.0-r0",
  "L:MIT",
  "U:https://nodejs.org/",
  "o:nodejs",
  "",
  "P:npm",
  "V:11.6.2-r0",
  "L:Artistic-2.0",
  "o:nodejs",
  "",
].join("\n");

const LOCK = JSON.stringify({
  lockfileVersion: 3,
  packages: {
    "": { name: "app", version: "1.0.0" },
    "node_modules/vite": {
      version: "8.4.1",
      license: "MIT",
      resolved: "https://registry.npmjs.org/vite/-/vite-8.4.1.tgz",
    },
    "node_modules/@scope/pkg": {
      version: "2.0.0",
      license: "Apache-2.0",
      resolved: "https://registry.npmjs.org/@scope/pkg/-/pkg-2.0.0.tgz",
    },
    "node_modules/vite/node_modules/nested": { version: "0.1.0", license: "ISC" },
    "node_modules/@esbuild/darwin-arm64": { version: "0.25.0", license: "MIT", optional: true },
  },
});

const THIRD_PARTY = [
  "# Third-party software",
  "",
  "## The kernel bundle (`unkernel.wasm`)",
  "",
  "- **Linux** 7.3, GPL-2.0 ([LICENSE](LICENSE) has the text). The source is",
  "  the stable tag from kernel.org.",
  "- **BusyBox** 1.37.0, GPL-2.0: Alpine Linux's `busybox-static` package",
  "  in the base initramfs.",
  "",
  "## The guest GL renderer",
  "",
  "- **virglrenderer**, MIT, much of it derived from Mesa.",
  "",
].join("\n");

void describe("ID とパス", () => {
  const hash = "a".repeat(8) + "b".repeat(56);

  void test("os-id は版と SHA-256 の先頭 8 桁になる", () => {
    assert.deepEqual(computeOsId("node-24.13.0-r0", hash), {
      ok: true,
      value: "node-24.13.0-r0-aaaaaaaa",
    });
  });

  void test("同じ入力から同じ ID ができ、内容が変わると ID が変わる", () => {
    const again = computeNmId(sha("lock"), sha("image"));
    assert.deepEqual(computeNmId(sha("lock"), sha("image")), again);
    assert.notDeepEqual(computeNmId(sha("lock"), sha("image2")), again);
    assert.equal(again.ok && again.value, `${sha("lock").slice(0, 8)}-${sha("image").slice(0, 8)}`);
  });

  void test("SHA-256 の形でない値と使えない版を断る", () => {
    assert.equal(computeOsId("node-1", "zz").ok, false);
    assert.equal(computeOsId("///", hash).ok, false);
    assert.equal(computeNmId(hash, "short").ok, false);
  });

  void test("不変パスを DesignDoc の配置どおりに解決する", () => {
    const result = resolveImagePaths({
      materialId: "node-pg",
      osId: "node-1-aaaaaaaa",
      nmId: "11111111-22222222",
      unkernelVersion: "0.3.0-261211-8c60aa6",
    });
    assert.ok(result.ok);
    const p = result.value;
    assert.equal(p.os, "os/node/node-1-aaaaaaaa/pruned.erofs");
    assert.equal(p.nm, "nm/node-pg/11111111-22222222/nm-pb.erofs");
    assert.equal(p.kernel, "kernel/0.3.0-261211-8c60aa6/unkernel-smp.wasm");
    assert.equal(p.manifest, "node/node-pg.json");
    assert.equal(p.notice.os, "os/node/node-1-aaaaaaaa/NOTICE.md");
    assert.equal(p.sbom.nm, "nm/node-pg/11111111-22222222/sbom.json");
  });

  void test("パスの区間にできない値を断る", () => {
    const base = { materialId: "m", osId: "o", nmId: "n", unkernelVersion: "v" };
    assert.equal(resolveImagePaths({ ...base, materialId: "../x" }).ok, false);
    assert.equal(resolveImagePaths({ ...base, osId: "a/b" }).ok, false);
    assert.equal(resolveImagePaths({ ...base, unkernelVersion: "" }).ok, false);
  });
});

void describe("部品の取り出し", () => {
  void test("apk のデータベースから名前、版、ライセンス、ソースを取る", () => {
    const result = parseApkInstalled(APK, "3.24");
    assert.ok(result.ok);
    const busybox = result.value.find((c) => c.name === "busybox");
    assert.equal(busybox?.license, "GPL-2.0-only");
    assert.deepEqual(busybox?.sources, [
      "https://busybox.net/",
      "https://gitlab.alpinelinux.org/alpine/aports/-/commit/deadbeef",
    ]);
    assert.equal(busybox?.purl, "pkg:apk/alpine/busybox@1.37.0-r20?arch=aarch64");
    assert.equal(result.value.length, 3);
  });

  void test("lock から依存を取り、ルートと別名の入れ子を扱う", () => {
    const result = parseNpmLock(LOCK);
    assert.ok(result.ok);
    assert.deepEqual(
      result.value.map((c) => c.name),
      ["vite", "@scope/pkg", "nested", "@esbuild/darwin-arm64"],
    );
    assert.equal(result.value[1]?.purl, "pkg:npm/%40scope/pkg@2.0.0");
  });

  void test("installed で入っていない依存を除く", () => {
    const result = parseNpmLock(LOCK, { installed: (key) => !key.includes("darwin") });
    assert.ok(result.ok);
    assert.equal(
      result.value.some((c) => c.name.includes("darwin")),
      false,
    );
  });

  void test("lock にライセンスが無いとき fallback の値を使い、無ければ欠落として検知する", () => {
    const lock = JSON.stringify({
      lockfileVersion: 3,
      packages: { "node_modules/a": { version: "1.0.0" }, "node_modules/b": { version: "1.0.0" } },
    });
    const parsed = parseNpmLock(lock, { fallback: (key) => (key.endsWith("/a") ? "MIT" : null) });
    assert.ok(parsed.ok);
    assert.equal(parsed.value[0]?.license, "MIT");
    const checked = validateComponents(parsed.value);
    assert.equal(checked.ok, false);
    assert.match(checked.ok ? "" : checked.error, /npm:b: ライセンスが空/);
  });

  void test("壊れた lock を断る", () => {
    assert.equal(parseNpmLock("{").ok, false);
    assert.equal(parseNpmLock("{}").ok, false);
  });

  void test("依存が 0 件の lock は、allowNoDependencies のときだけ部品 0 件になる", () => {
    const empty = JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "app" } } });
    assert.equal(parseNpmLock(empty).ok, false);
    assert.deepEqual(parseNpmLock(empty, { allowNoDependencies: true }), { ok: true, value: [] });
    const skipped = parseNpmLock(LOCK, { installed: () => false, allowNoDependencies: true });
    assert.equal(skipped.ok, false);
  });

  void test("同じ名前と版が複数の階層に入る lock は 1 件にまとめ、入手先を和集合にする", () => {
    const lock = JSON.stringify({
      lockfileVersion: 3,
      packages: {
        "node_modules/dup": { version: "1.0.0", license: "MIT", resolved: "https://r/dup-1.tgz" },
        "node_modules/a/node_modules/dup": {
          version: "1.0.0",
          license: "MIT",
          resolved: "https://r/dup-1b.tgz",
        },
        "node_modules/b/node_modules/dup": { version: "2.0.0", license: "MIT" },
      },
    });
    const result = parseNpmLock(lock);
    assert.ok(result.ok);
    assert.deepEqual(
      result.value.map((c) => c.purl),
      ["pkg:npm/dup@1.0.0", "pkg:npm/dup@2.0.0"],
    );
    assert.deepEqual(result.value[0]?.sources, [
      "https://r/dup-1.tgz",
      "https://r/dup-1b.tgz",
      "https://www.npmjs.com/package/dup/v/1.0.0",
    ]);
    assert.equal(validateComponents(result.value).ok, true);
    const sbom = buildSbom({ name: "n", version: "v" }, result.value);
    const refs = sbom.components.map((c) => c["bom-ref"]);
    assert.equal(new Set(refs).size, refs.length);
    const notice = renderNotice({ title: "t", id: "i", sourceNotes: [] }, result.value);
    assert.equal(notice.split("\n").filter((line) => line.startsWith("| dup | 1.0.0 |")).length, 1);
  });

  void test("purl が重複した部品を欠落として検知する", () => {
    const c = { origin: "npm", name: "x", version: "1", license: "MIT", sources: ["u"], purl: "p" };
    const checked = validateComponents([c, c]);
    assert.match(checked.ok ? "" : checked.error, /purl が重複している/);
  });

  void test("npm の別名は lock の name を実体の名前として使う", () => {
    const lock = JSON.stringify({
      lockfileVersion: 3,
      packages: {
        "node_modules/alias": { name: "real-pkg", version: "3.0.0", license: "MIT" },
        "node_modules/@s/alias2": { name: "@s/real2", version: "1.0.0", license: "MIT" },
      },
    });
    const result = parseNpmLock(lock);
    assert.ok(result.ok);
    assert.deepEqual(
      result.value.map((c) => [c.name, c.purl]),
      [
        ["real-pkg", "pkg:npm/real-pkg@3.0.0"],
        ["@s/real2", "pkg:npm/%40s/real2@1.0.0"],
      ],
    );
    assert.ok(result.value[0]?.sources.includes("https://www.npmjs.com/package/real-pkg/v/3.0.0"));
  });

  void test("THIRD-PARTY.md のカーネルの節から Linux と BusyBox を取り、GPL-2.0 を GPL-2.0-only にそろえる", () => {
    const result = parseUnkernelThirdParty(THIRD_PARTY, "0.3.0-261211-8c60aa6", "3.24");
    assert.ok(result.ok);
    assert.deepEqual(
      result.value.map((c) => [c.name, c.version, c.license]),
      [
        ["Linux", "7.3", "GPL-2.0-only"],
        ["BusyBox", "1.37.0", "GPL-2.0-only"],
        ["unkernel", "0.3.0-261211-8c60aa6", "GPL-2.0-or-later"],
      ],
    );
    assert.equal(hasGpl2Only(result.value), true);
  });

  void test("Linux と BusyBox の入手先に版のタグと Alpine のブランチを含める", () => {
    const result = parseUnkernelThirdParty(THIRD_PARTY, "0.3.0-x", "3.24");
    assert.ok(result.ok);
    const linux = result.value.find((c) => c.name === "Linux");
    const busybox = result.value.find((c) => c.name === "BusyBox");
    assert.ok(
      linux?.sources.includes(
        "https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/tag/?h=v7.3",
      ),
    );
    assert.ok(
      busybox?.sources.includes(
        "https://github.com/pithings/unkernel/tree/v0.3.0-x/guest/base/pins.sh",
      ),
    );
    assert.ok(
      busybox?.sources.includes(
        "https://gitlab.alpinelinux.org/alpine/aports/-/tree/3.24-stable/main/busybox",
      ),
    );
  });

  void test("版が無い項目は欠落として検知する", () => {
    const text = THIRD_PARTY.replace("- **Linux** 7.3, GPL-2.0", "- **Linux**, GPL-2.0");
    const result = parseUnkernelThirdParty(text, "1", "3.24");
    assert.ok(result.ok);
    assert.equal(result.value.find((c) => c.name === "Linux")?.version, "");
    const checked = validateComponents(result.value);
    assert.match(checked.ok ? "" : checked.error, /kernel:Linux: 版が空/);
  });

  void test("apk のデータベースが空のとき断り、L: が無いパッケージは欠落として検知する", () => {
    assert.equal(parseApkInstalled("", "3.24").ok, false);
    assert.equal(parseApkInstalled("\n\n", "3.24").ok, false);
    const result = parseApkInstalled("P:nolicense\nV:1-r0\n", "3.24");
    assert.ok(result.ok);
    const checked = validateComponents(result.value);
    assert.match(checked.ok ? "" : checked.error, /alpine:nolicense: ライセンスが空/);
  });

  void test("Alpine の検索 URL はパッケージ名をエンコードする", () => {
    const result = parseApkInstalled("P:a&b\nV:1\nL:MIT\n", "3.24");
    assert.ok(result.ok);
    assert.ok(result.value[0]?.sources.some((u) => u.includes("name=a%26b&branch=v3.24")));
  });

  void test("カーネルの節が無い THIRD-PARTY.md を断る", () => {
    assert.equal(parseUnkernelThirdParty("# x\n", "1", "3.24").ok, false);
  });

  void test("ライセンスの正規化とコピーレフトの判定", () => {
    assert.equal(normalizeLicense("GPL-2.0"), "GPL-2.0-only");
    assert.equal(normalizeLicense("GPL-2.0+ AND MIT"), "GPL-2.0-or-later AND MIT");
    assert.equal(normalizeLicense("LGPL-2.1-or-later"), "LGPL-2.1-or-later");
    assert.equal(isCopyleft("MIT AND GPL-2.0-only"), true);
    assert.equal(isCopyleft("MIT"), false);
  });
});

void describe("欠落の検知", () => {
  void test("名前、版、ライセンス、ソースのどれが欠けても失敗し、必須の部品が無いときも失敗する", () => {
    const base = {
      origin: "npm",
      name: "x",
      version: "1",
      license: "MIT",
      sources: ["u"],
      purl: "p",
    };
    assert.equal(validateComponents([base]).ok, true);
    for (const patch of [{ name: "" }, { version: "" }, { license: "" }, { sources: [] }]) {
      assert.equal(validateComponents([{ ...base, ...patch }]).ok, false);
    }
    const missing = validateComponents([base], ["vite"]);
    assert.match(missing.ok ? "" : missing.error, /必須の部品がない: vite/);
  });

  void test("コードポイント順で並べ、ロケールに依存しない", () => {
    const make = (name) => ({
      origin: "npm",
      name,
      version: "1",
      license: "MIT",
      sources: ["u"],
      purl: `pkg:npm/${name}@1`,
    });
    const notice = renderNotice({ title: "t", id: "i", sourceNotes: [] }, [
      make("b"),
      make("B"),
      make("a"),
    ]);
    const names = notice
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.includes("名前") && !line.includes("---"))
      .map((line) => line.split(" | ")[0]);
    assert.deepEqual(names.slice(0, 3), ["| B", "| a", "| b"]);
  });

  void test("GPL-2.0-only の有無を判定する", () => {
    assert.equal(hasGpl2Only([{ license: "MIT" }]), false);
    assert.equal(hasGpl2Only([{ license: "GPL-2.0-or-later" }]), false);
    assert.equal(hasGpl2Only([{ license: "MIT AND GPL-2.0-only" }]), true);
  });
});

void describe("NOTICE.md と sbom.json", () => {
  const apk = parseApkInstalled(APK, "3.24");
  const components = apk.ok ? apk.value : [];
  const subject = { title: "OS", id: "node-1-aaaaaaaa", sourceNotes: ["補足"] };

  void test("NOTICE.md はコピーレフトの部品を先に載せ、全部品を並べ、同じ入力で同じ文字列になる", () => {
    const notice = renderNotice(subject, components);
    assert.equal(notice, renderNotice(subject, [...components].reverse()));
    assert.match(notice, /コピーレフトのライセンスを含むものは 1 件/);
    assert.match(notice, /\| busybox \| 1\.37\.0-r20 \| GPL-2\.0-only \|/);
    assert.ok(
      notice.indexOf("## コピーレフトのライセンスを含む部品") < notice.indexOf("## すべての部品"),
    );
    for (const c of components) assert.ok(notice.includes(`| ${c.name} |`));
  });

  void test("sbom.json は CycloneDX の形で、全部品のライセンスとソースを持ち、決定的である", () => {
    const sbom = buildSbom({ name: "pruned.erofs", version: "node-1-aaaaaaaa" }, components);
    assert.equal(sbom.bomFormat, "CycloneDX");
    assert.equal(sbom.specVersion, "1.5");
    assert.deepEqual(
      sbom,
      buildSbom({ name: "pruned.erofs", version: "node-1-aaaaaaaa" }, [...components].reverse()),
    );
    const list = sbom.components;
    assert.equal(list.length, components.length);
    const busybox = list.find((c) => c.name === "busybox");
    assert.deepEqual(busybox.licenses, [{ license: { id: "GPL-2.0-only" } }]);
    assert.equal(busybox.externalReferences.length, 2);
    assert.match(sbom.serialNumber, /^urn:uuid:[0-9a-f-]{36}$/);
  });

  void test("sbom.json の externalReferences.type は CycloneDX 1.5 の許可列挙に収まる", () => {
    const allowed = new Set([
      "vcs",
      "issue-tracker",
      "website",
      "advisories",
      "bom",
      "mailing-list",
      "social",
      "chat",
      "documentation",
      "support",
      "distribution",
      "license",
      "build-meta",
      "build-system",
      "other",
    ]);
    const kernel = parseUnkernelThirdParty(THIRD_PARTY, "0.3.0-x", "3.24");
    const npm = parseNpmLock(LOCK);
    assert.ok(kernel.ok && npm.ok);
    const sbom = buildSbom({ name: "n", version: "v" }, [
      ...components,
      ...kernel.value,
      ...npm.value,
    ]);
    const types = sbom.components.flatMap((c) => c.externalReferences.map((r) => r.type));
    assert.ok(types.length > 0);
    for (const type of types) assert.ok(allowed.has(type), type);
    for (const type of new Set(types)) assert.ok(CDX_REFERENCE_TYPES.includes(type), type);
    assert.ok(types.includes("vcs") && types.includes("distribution") && types.includes("website"));
  });

  void test("SPDX でないライセンスは license.name に入れ、SPDX の複合式は expression にする", () => {
    const make = (license) => ({
      origin: "npm",
      name: "x",
      version: "1",
      license,
      sources: ["u"],
      purl: "p",
    });
    const lic = (license) =>
      buildSbom({ name: "n", version: "v" }, [make(license)]).components[0].licenses;
    assert.deepEqual(lic("Public-Domain"), [{ license: { name: "Public-Domain" } }]);
    assert.deepEqual(lic("SEE LICENSE IN LICENSE.txt"), [
      { license: { name: "SEE LICENSE IN LICENSE.txt" } },
    ]);
    assert.deepEqual(lic("MIT AND Public-Domain"), [
      { license: { name: "MIT AND Public-Domain" } },
    ]);
    assert.deepEqual(lic("MIT"), [{ license: { id: "MIT" } }]);
    assert.deepEqual(lic("(MIT OR Apache-2.0)"), [{ expression: "(MIT OR Apache-2.0)" }]);
    assert.deepEqual(lic("GPL-2.0-only WITH Classpath-exception-2.0"), [
      { expression: "GPL-2.0-only WITH Classpath-exception-2.0" },
    ]);
    assert.equal(isSpdxExpression("MIT AND"), false);
    assert.equal(isSpdxExpression("(MIT"), false);
    assert.equal(isSpdxExpression(""), false);
  });

  void test("式のライセンスは expression にする", () => {
    const sbom = buildSbom({ name: "n", version: "v" }, [
      {
        origin: "npm",
        name: "x",
        version: "1",
        license: "MIT OR Apache-2.0",
        sources: ["u"],
        purl: "pkg:npm/x@1",
      },
    ]);
    assert.deepEqual(sbom.components[0].licenses, [{ expression: "MIT OR Apache-2.0" }]);
  });
});

void describe("著作権表示とライセンス全文", () => {
  const component = (name, license) => ({
    origin: "npm",
    name,
    version: "1.0.0",
    license,
    sources: ["u"],
    purl: `pkg:npm/${name}@1.0.0`,
  });
  const texts = new Map([
    ["MIT", "MIT text\n"],
    ["Apache-2.0", "Apache text\n"],
    ["GPL-2.0-only", "GPL text\n"],
  ]);
  const render = (components, evidence = new Map(), standard = texts) =>
    renderLicenseSections(components, evidence, standard);

  void test("著作権表示の行を取り出し、条文と記入例は除く", () => {
    const text = [
      "Copyright (c) 2010 - 2021 Brian Carlson",
      " * Copyright 2017 Lovell Fuller and others.",
      "Copyright Joyent, Inc. and other Node contributors.",
      "© 1995-2016 International Business Machines Corporation and others",
      "Copyright [yyyy] [name of copyright owner]",
      "Copyright (C) 1989, 1991 Free Software Foundation, Inc.",
      "Copyright (C) <year>  <name of author>",
      "Copyright (c) 20xx Someone",
      "Copyright (c) their respective copyright owners",
      "copyright notice and this permission notice",
      "copyright license to reproduce, prepare Derivative Works of,",
      "(c) You may retain, in the Source form",
      "COPYRIGHT HOLDERS BE LIABLE",
      "Copyright Holder may include your modifications",
    ].join("\n");
    assert.deepEqual(extractCopyrights([text, "Copyright 2017 Lovell Fuller and others."]), [
      "Copyright (c) 2010 - 2021 Brian Carlson",
      "Copyright 2017 Lovell Fuller and others.",
      "Copyright Joyent, Inc. and other Node contributors.",
      "© 1995-2016 International Business Machines Corporation and others",
    ]);
  });

  void test("Markdown の最初の見出しより前だけを取り出す", () => {
    assert.equal(markdownPreamble("<!-- Copyright -->\n\n# T\nbody"), "<!-- Copyright -->\n\n");
  });

  void test("HTML はタグを除き、文字参照を 1 回だけ復号する", () => {
    const text = htmlToText(
      '<!DOCTYPE html><html><head><style>a{}</style></head><body><p>A &amp;lt; B\n see <a href="x">LICENSE</a>.</p><i>&#169; X &copy;</i></body></html>',
    );
    assert.equal(text, "A &lt; B see LICENSE.\n\n© X ©\n");
  });

  void test("表示がないときは知らせ、同梱の全文がなければ共通の全文を重複なく載せる", () => {
    const result = render([
      component("b", "(MIT OR Apache-2.0)"),
      component("a", "MIT"),
      component("c", "GPL-2.0-or-later"),
    ]);
    assert.equal(result.ok, true);
    assert.match(result.value, /### a 1\.0\.0[\s\S]*### b 1\.0\.0[\s\S]*### c 1\.0\.0/);
    assert.match(result.value, /著作権表示: 配布ファイルに著作権の表示なし\n/);
    assert.match(result.value, /GPL-2\.0-or-later（本文は GPL-2\.0-only）/);
    assert.deepEqual(result.value.split("## 共通ライセンス全文")[1].match(/^### .+$/gm), [
      "### Apache-2.0",
      "### GPL-2.0-only",
      "### MIT",
    ]);
  });

  void test("同梱の全文は、本文のバッククォートより長いフェンスで載せる", () => {
    const evidence = new Map([
      [
        "pkg:npm/a@1.0.0",
        {
          copyrights: ["Copyright 2020 A"],
          files: [{ name: "LICENSE", text: "```\nbody\n```\n", complete: true }],
        },
      ],
    ]);
    const result = render([component("a", "Unknown-1.0")], evidence);
    assert.equal(result.ok, true);
    assert.match(result.value, /````text\n```\nbody\n```\n````/);
    assert.doesNotMatch(result.value, /## 共通ライセンス全文/);
  });

  void test("全文でない知らせには共通の全文を併せて載せる", () => {
    const evidence = new Map([
      [
        "pkg:npm/a@1.0.0",
        { copyrights: [], files: [{ name: "license.html", text: "moved\n", complete: false }] },
      ],
    ]);
    const result = render([component("a", "MIT")], evidence);
    assert.match(result.value, /#### license\.html[\s\S]*## 共通ライセンス全文[\s\S]*MIT text/);
  });

  void test("blessing で表示がないときは、パブリックドメイン宣言と書く", () => {
    const result = render([component("s", "blessing")], new Map(), new Map([["blessing", "b"]]));
    assert.match(result.value, /配布ファイルに著作権の表示なし（パブリックドメイン宣言）/);
  });

  void test("標準の全文がない識別子は失敗し、部品 0 件は何も足さず、同じ入力は同じ出力になる", () => {
    const failed = render([component("a", "MIT AND Unknown-1.0")]);
    assert.equal(failed.ok, false);
    assert.match(failed.error, /標準の全文がない: Unknown-1\.0/);
    assert.deepEqual(render([]), { ok: true, value: "" });
    const two = [component("b", "MIT"), component("a", "MIT")];
    assert.deepEqual(render(two), render([...two].reverse()));
  });
});

void describe("上流の文書の写し", () => {
  const overridesDir = join(import.meta.dirname, "unkernel-license-overrides");
  const groups = readSources(join(import.meta.dirname, "unkernel-sources.json"));

  void test("写しの SHA-256 が合い、著作権の表示は写しの中にある", () => {
    const overrides = readOverrides(overridesDir);
    assert.equal(overrides.size, 26);
    for (const [purl, entry] of overrides) {
      if (entry.copyrightFrom !== undefined) continue;
      for (const line of entry.copyrights ?? []) {
        const [, aportsFile] = /（aports の `main\/musl\/(.+)`）$/.exec(line) ?? [];
        if (aportsFile !== undefined) {
          const musl = groups.find((group) => group.name === "musl");
          assert.ok(
            musl.files.some((file) => file.path === `aports/${aportsFile}`),
            line,
          );
          continue;
        }
        assert.ok(
          entry.files.some((file) => file.text.includes(line)),
          `${purl}: ${line}`,
        );
      }
    }
  });

  void test("写しを書き換えると失敗する", () => {
    const copy = mkdtempSync(join(tmpdir(), "unkernel-overrides-"));
    try {
      cpSync(overridesDir, copy, { recursive: true });
      appendFileSync(join(copy, "texts/zlib/LICENSE.txt"), "x");
      assert.throws(() => readOverrides(copy), /SHA-256 が合わない: texts\/zlib\/LICENSE\.txt/);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  void test("配布ファイルから取れた表示と文書は、写しで置き換えない", () => {
    const zlib = {
      origin: "alpine",
      name: "zlib",
      version: "1.3.2-r1",
      license: "Zlib",
      sources: [],
      purl: "pkg:apk/alpine/zlib@1.3.2-r1?arch=aarch64",
    };
    const own = { copyrights: ["own"], files: [{ name: "OWN", text: "o", complete: true }] };
    const result = supplementEvidence(
      [zlib],
      new Map([[zlib.purl, own]]),
      readOverrides(overridesDir),
      "0.3.0-test",
    ).get(zlib.purl);
    assert.deepEqual(result, { ...own, origins: [] });
  });
});

/** CLI は控えの組の無い GPL の部品で失敗するので、控えの一覧にある版を使う。 */
const KERNEL_VERSION = "0.3.0-261211-8c60aa6";
const CLI_APK = APK.replace("V:1.37.0-r20", "V:1.37.0-r31");

void describe("CLI（モックの入力で全体を実行する）", () => {
  let dir;
  const run = (extra = [], outDir = "out") =>
    execFileSync(
      process.execPath,
      [
        join(import.meta.dirname, "build-unkernel-images.mts"),
        "--out",
        join(dir, outDir),
        "--material-id",
        "node-http",
        "--unkernel-version",
        KERNEL_VERSION,
        "--pruned",
        join(dir, "pruned.erofs"),
        "--nm-pb",
        join(dir, "nm-pb.erofs"),
        "--kernel-wasm",
        join(dir, "k.wasm"),
        "--package-lock",
        join(dir, "package-lock.json"),
        "--apk-installed",
        join(dir, "apk-installed"),
        "--third-party",
        join(dir, "THIRD-PARTY.md"),
        "--alpine-release",
        "3.24",
        "--node-modules",
        join(dir, "node_modules"),
        ...extra,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  const read = (path) => readFileSync(join(dir, "out/images", path));

  before(() => {
    dir = mkdtempSync(join(tmpdir(), "unkernel-images-"));
    writeFileSync(join(dir, "pruned.erofs"), Buffer.from("pruned-image".repeat(100)));
    writeFileSync(join(dir, "nm-pb.erofs"), Buffer.from("nm-image".repeat(100)));
    writeFileSync(join(dir, "k.wasm"), Buffer.from("\0asm-kernel".repeat(500)));
    writeFileSync(join(dir, "package-lock.json"), LOCK);
    writeFileSync(join(dir, "apk-installed"), CLI_APK);
    writeFileSync(join(dir, "THIRD-PARTY.md"), THIRD_PARTY);
    mkdirSync(join(dir, "out"));
    for (const name of ["vite", "@scope/pkg", "vite/node_modules/nested", "@esbuild/darwin-arm64"])
      installModule(name, {});
  });
  const installModule = (name, manifest) => {
    mkdirSync(join(dir, "node_modules", name), { recursive: true });
    writeFileSync(
      join(dir, "node_modules", name, "package.json"),
      JSON.stringify({ name, ...manifest }),
    );
  };
  const withLock = (mutate) => {
    const lock = JSON.parse(LOCK);
    mutate(lock.packages);
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify(lock));
  };
  const failure = (fn) => {
    try {
      fn();
    } catch (error) {
      return error;
    }
    assert.fail("失敗するはずの実行が成功した");
  };
  after(() => rmSync(dir, { recursive: true, force: true }));

  void test("規定のパスに出力し、起点 JSON のサイズと SHA-256 が実ファイルと一致する", () => {
    const manifest = JSON.parse(run());
    assert.deepEqual(JSON.parse(read("node/node-http.json").toString()), manifest);
    for (const entry of [manifest.os, manifest.nm, manifest.kernel]) {
      const bytes = read(entry.path);
      assert.equal(entry.size, bytes.byteLength);
      assert.equal(entry.sha256, sha(bytes));
    }
    assert.equal(manifest.os.path, `os/node/${manifest.osId}/pruned.erofs`);
    assert.equal(manifest.nm.path, `nm/node-http/${manifest.nmId}/nm-pb.erofs`);
    assert.equal(manifest.kernel.path, `kernel/${KERNEL_VERSION}/unkernel-smp.wasm`);
    assert.equal(manifest.kernel.contentEncoding, "br");
    const wasm = brotliDecompressSync(read(manifest.kernel.path));
    assert.equal(sha(wasm), manifest.kernel.rawSha256);
    assert.equal(wasm.byteLength, manifest.kernel.rawSize);
    assert.match(manifest.osId, /^node-24\.13\.0-r0-[0-9a-f]{8}$/);
    for (const key of ["os", "nm", "kernel"]) {
      assert.ok(read(manifest.notice[key]).length > 0);
      assert.ok(JSON.parse(read(manifest.sbom[key]).toString()).components.length > 0);
    }
    assert.match(read(manifest.notice.os).toString(), /busybox/);
    assert.match(read(manifest.notice.nm).toString(), /@scope\/pkg/);
    assert.match(read(manifest.notice.kernel).toString(), /Linux \| 7\.3 \| GPL-2\.0-only/);
  });

  void test("同じ入力で 2 回流すと同じ ID と同じ出力になる", () => {
    const first = run();
    const second = run();
    assert.equal(first, second);
  });

  void test("依存が 0 件の lock は、引数なしでは失敗し、--allow-no-dependencies では空の一式を出す", () => {
    withLock((packages) => {
      for (const key of Object.keys(packages)) if (key !== "") delete packages[key];
    });
    try {
      assert.throws(() => run([], "out-empty"), /package-lock.json に依存がない/);
      const manifest = JSON.parse(run(["--allow-no-dependencies"], "out-empty"));
      const output = (path) => readFileSync(join(dir, "out-empty/images", path)).toString();
      assert.deepEqual(JSON.parse(output(manifest.sbom.nm)).components, []);
      assert.match(output(manifest.notice.nm), /部品は 0 件/);
      assert.deepEqual(JSON.parse(output("node/node-http.json")), manifest);
    } finally {
      writeFileSync(join(dir, "package-lock.json"), LOCK);
    }
  });

  void test("必須の依存が lock に無いときは失敗する", () => {
    assert.throws(() => run(["--require-nm", "react"]), /必須の部品がない: react/);
  });

  void test("THIRD-PARTY* と NOTICE* は第三者ライセンス文書として載せ、部品の著作権表示に混ぜない", () => {
    const files = {
      "THIRD-PARTY-LICENSE": "Copyright (c) 2001 Bundled\n",
      ThirdPartyNotices: "Copyright (c) 2002 Other\n",
      Notice: "Copyright (c) 2003 Notice\n",
      "notice.js": "Copyright (c) 2004 Code\n",
    };
    for (const [name, text] of Object.entries(files))
      writeFileSync(join(dir, "node_modules/vite", name), text);
    try {
      const manifest = JSON.parse(run([], "out-third"));
      const notice = readFileSync(join(dir, "out-third/images", manifest.notice.nm)).toString();
      const section = notice.split("### vite ")[1].split("\n### ")[0];
      const [summary] = section.split("\n#### ");
      assert.match(summary, /- 著作権表示: 配布ファイルに著作権の表示なし\n/);
      assert.match(
        summary,
        /- 同梱の第三者ライセンス文書: `Notice`、`THIRD-PARTY-LICENSE`、`ThirdPartyNotices`\n/,
      );
      assert.match(summary, /- ライセンス全文: 「共通ライセンス全文」の MIT/);
      assert.match(
        section,
        /#### THIRD-PARTY-LICENSE\n\n```text\nCopyright \(c\) 2001 Bundled\n```/,
      );
      assert.match(section, /#### Notice\n\n```text\nCopyright \(c\) 2003 Notice\n```/);
      assert.doesNotMatch(section, /2004 Code/);
    } finally {
      for (const name of Object.keys(files)) rmSync(join(dir, "node_modules/vite", name));
    }
  });

  void test("--require-os-licenses は、指定の部品にライセンスの文書がないと終了コード 1 で失敗する", () => {
    mkdirSync(join(dir, "os-licenses/npm"), { recursive: true });
    mkdirSync(join(dir, "os-licenses/nodejs"), { recursive: true });
    writeFileSync(join(dir, "os-licenses/npm/LICENSE"), "text\n");
    const withDir = (names) => [
      "--os-licenses-dir",
      join(dir, "os-licenses"),
      "--require-os-licenses",
      names,
    ];
    assert.doesNotThrow(() => run(withDir("npm"), "out-require-os"));
    const error = failure(() => run(withDir("npm,nodejs,ghost"), "out-require-os-missing"));
    assert.equal(error.status, 1);
    assert.match(error.stderr, /OS の部品のライセンスの文書がない: nodejs、ghost/);
    assert.throws(
      () => run(["--require-os-licenses", "npm"], "out-require-os-nodir"),
      /OS の部品のライセンスの文書がない: npm/,
    );
  });

  void test("ライセンスが欠けた lock では失敗する", () => {
    const broken = JSON.parse(LOCK);
    delete broken.packages["node_modules/vite"].license;
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify(broken));
    assert.throws(() => run(), /npm:vite: ライセンスが空/);
    writeFileSync(join(dir, "package-lock.json"), LOCK);
  });

  void test("同じ版のカーネルで内容が違うとき、上書きせず終了コード 1 で失敗する", () => {
    run([], "out-immutable");
    const kernelPath = `out-immutable/images/kernel/${KERNEL_VERSION}/unkernel-smp.wasm`;
    const before = readFileSync(join(dir, kernelPath));
    writeFileSync(join(dir, "k.wasm"), Buffer.from("\0asm-other-kernel".repeat(500)));
    try {
      const error = failure(() => run([], "out-immutable"));
      assert.equal(error.status, 1);
      assert.match(error.stderr, /不変パスに別の内容のファイルがある/);
      assert.deepEqual(readFileSync(join(dir, kernelPath)), before);
      writeFileSync(join(dir, "k.wasm"), Buffer.from("\0asm-kernel".repeat(500)));
      assert.doesNotThrow(() => run([], "out-immutable"));
    } finally {
      writeFileSync(join(dir, "k.wasm"), Buffer.from("\0asm-kernel".repeat(500)));
    }
  });

  void test("--node-modules が無いとき、終了コード 1 で失敗する", () => {
    const argv = [
      "--out",
      join(dir, "out-nonm"),
      "--material-id",
      "m",
      "--unkernel-version",
      "1",
      "--pruned",
      join(dir, "pruned.erofs"),
      "--nm-pb",
      join(dir, "nm-pb.erofs"),
      "--kernel-wasm",
      join(dir, "k.wasm"),
      "--package-lock",
      join(dir, "package-lock.json"),
      "--apk-installed",
      join(dir, "apk-installed"),
      "--third-party",
      join(dir, "THIRD-PARTY.md"),
      "--alpine-release",
      "3.24",
    ];
    const error = failure(() =>
      execFileSync(
        process.execPath,
        [join(import.meta.dirname, "build-unkernel-images.mts"), ...argv],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      ),
    );
    assert.equal(error.status, 1);
    assert.match(error.stderr, /必須の引数がない: --node-modules/);
  });

  void test("--node-modules を渡すと、入っていない依存を除き、lock にないライセンスを package.json から補う", () => {
    withLock((packages) => {
      packages["node_modules/ghost"] = { version: "1.0.0" };
      packages["node_modules/nolic"] = { version: "1.0.0" };
    });
    try {
      installModule("nolic", { license: "BSD-2-Clause" });
      const manifest = JSON.parse(run([], "out-nm"));
      const notice = readFileSync(join(dir, "out-nm/images", manifest.notice.nm)).toString();
      assert.doesNotMatch(notice, /ghost/);
      assert.match(notice, /\| nolic \| 1\.0\.0 \| BSD-2-Clause \|/);
    } finally {
      writeFileSync(join(dir, "package-lock.json"), LOCK);
    }
  });

  void test("package.json にもライセンスが無い依存は失敗する", () => {
    withLock((packages) => {
      packages["node_modules/nolic2"] = { version: "1.0.0" };
    });
    try {
      installModule("nolic2", {});
      assert.throws(() => run([], "out-nm2"), /npm:nolic2: ライセンスが空/);
    } finally {
      writeFileSync(join(dir, "package-lock.json"), LOCK);
    }
  });

  void test("GPL-2.0-only の部品がカーネルに無いとき失敗する", () => {
    writeFileSync(join(dir, "THIRD-PARTY.md"), THIRD_PARTY.replaceAll("GPL-2.0", "MIT"));
    try {
      assert.throws(() => run([], "out-nogpl"), /GPL-2\.0-only が 1 件もない/);
    } finally {
      writeFileSync(join(dir, "THIRD-PARTY.md"), THIRD_PARTY);
    }
  });

  void test("apk のデータベースが空のときと、版の無いカーネルの項目は失敗する", () => {
    writeFileSync(join(dir, "apk-installed"), "");
    try {
      assert.throws(() => run([], "out-emptyapk"), /apk のデータベースにパッケージがない/);
    } finally {
      writeFileSync(join(dir, "apk-installed"), CLI_APK);
    }
    writeFileSync(
      join(dir, "THIRD-PARTY.md"),
      THIRD_PARTY.replace("- **Linux** 7.3,", "- **Linux**,"),
    );
    try {
      assert.throws(() => run([], "out-nover"), /kernel:Linux: 版が空/);
    } finally {
      writeFileSync(join(dir, "THIRD-PARTY.md"), THIRD_PARTY);
    }
  });

  void test("別名と入れ子の重複がある lock でも、bom-ref が一意で NOTICE.md に重複行が出ない", () => {
    withLock((packages) => {
      packages["node_modules/alias"] = { name: "real-pkg", version: "3.0.0", license: "MIT" };
      packages["node_modules/vite/node_modules/dup"] = { version: "1.0.0", license: "MIT" };
      packages["node_modules/dup"] = { version: "1.0.0", license: "MIT" };
    });
    try {
      installModule("alias", {});
      installModule("dup", {});
      installModule("vite/node_modules/dup", {});
      const manifest = JSON.parse(run([], "out-dup"));
      const sbom = JSON.parse(
        readFileSync(join(dir, "out-dup/images", manifest.sbom.nm)).toString(),
      );
      const refs = sbom.components.map((c) => c["bom-ref"]);
      assert.equal(new Set(refs).size, refs.length);
      assert.ok(refs.includes("pkg:npm/real-pkg@3.0.0"));
      const notice = readFileSync(join(dir, "out-dup/images", manifest.notice.nm)).toString();
      assert.equal(
        notice.split("\n").filter((line) => line.startsWith("| dup | 1.0.0 |")).length,
        1,
      );
    } finally {
      writeFileSync(join(dir, "package-lock.json"), LOCK);
    }
  });

  void test("OS と node_modules の NOTICE.md に、そのイメージの組み立てスクリプトを案内する", () => {
    const manifest = JSON.parse(run([], "out-scripts"));
    const read = (path) => readFileSync(join(dir, "out-scripts/images", path)).toString();
    const links = (path) =>
      [...read(path).matchAll(/fukuemon\.dev\/blob\/HEAD\/([^\s>)、]+)/g)].map((m) => m[1]);
    assert.deepEqual(links(manifest.notice.os), [
      "scripts/build-unkernel-erofs.sh",
      "scripts/unkernel-erofs/build-pruned.sh",
    ]);
    assert.deepEqual(links(manifest.notice.nm), [
      "scripts/build-unkernel-erofs.sh",
      "scripts/unkernel-erofs/build-nm-pb.sh",
    ]);
    for (const path of [...links(manifest.notice.os), ...links(manifest.notice.nm)])
      assert.ok(existsSync(join(import.meta.dirname, "..", path)), path);
    assert.deepEqual(links(manifest.notice.kernel), []);
  });

  void test("版が合う部品にだけ、上流の写しを足し、BusyBox の aports をコミットに固定する", () => {
    const zlib = (version) => `\nP:zlib\nV:${version}\nA:aarch64\nL:Zlib\n`;
    const build = (outDir, apk, unkernelVersion) => {
      writeFileSync(join(dir, "apk-installed"), CLI_APK + apk);
      try {
        const manifest = JSON.parse(run(["--unkernel-version", unkernelVersion], outDir));
        const read = (path) => readFileSync(join(dir, outDir, "images", path)).toString();
        const os = read(manifest.notice.os);
        return {
          zlib: os.slice(os.indexOf("### zlib ")),
          kernel: read(manifest.notice.kernel) + read(manifest.sbom.kernel),
        };
      } finally {
        writeFileSync(join(dir, "apk-installed"), CLI_APK);
      }
    };
    const pinned = "aports/-/tree/b52cea3aa8201f39769a614bd1a3d422eafc8a1c/main/busybox";
    const branch = "aports/-/tree/3.24-stable/main/busybox";

    const same = build("out-over", zlib("1.3.2-r1"), KERNEL_VERSION);
    assert.match(same.zlib, /- \(C\) 1995-2026 Jean-loup Gailly and Mark Adler\n/);
    assert.match(same.zlib, /- 同梱のファイルの取得元:\n {2}- LICENSE: <https:\/\/zlib\.net\//);
    assert.match(same.zlib, /#### LICENSE\n\n```text\n/);
    assert.ok(same.kernel.includes(pinned));
    assert.ok(!same.kernel.includes(branch));

    const other = build("out-other", zlib("1.3.3-r0"), KERNEL_VERSION);
    assert.match(other.zlib, /- 著作権表示: 配布ファイルに著作権の表示なし\n/);
    assert.doesNotMatch(other.zlib, /Gailly/);
    const components = [
      { purl: "pkg:generic/busybox@1.37.0", sources: [`https://example.com/alpine/${branch}`] },
    ];
    const overrides = readOverrides(join(import.meta.dirname, "unkernel-license-overrides"));
    assert.deepEqual(pinAports(components, overrides, "0.3.0-test"), components);
    assert.throws(() => build("out-nosource", "", "0.3.0-test"), /ソースの控えがない/);
  });

  void test("同梱の LICENSE と README から NOTICE.md を作り、sbom.json は変えない", () => {
    const base = JSON.parse(run([], "out-base"));
    const readOut = (out, path) => readFileSync(join(dir, out, "images", path)).toString();
    writeFileSync(join(dir, "node_modules/vite/LICENSE"), "MIT License\r\n");
    writeFileSync(join(dir, "node_modules/vite/README.md"), "Copyright 2017 Someone\n");
    writeFileSync(join(dir, "node_modules/vite/license.js"), "Copyright 2000 Code\n");
    try {
      const manifest = JSON.parse(run([], "out-license"));
      const notice = readOut("out-license", manifest.notice.nm);
      assert.match(
        notice,
        /- Copyright 2017 Someone\n[\s\S]*#### LICENSE\n\n```text\nMIT License\n```/,
      );
      assert.doesNotMatch(notice, /2000 Code/);
      for (const key of ["os", "nm", "kernel"])
        assert.equal(
          readOut("out-license", manifest.sbom[key]),
          readOut("out-base", base.sbom[key]),
        );
      assert.deepEqual(manifest, base);
    } finally {
      for (const name of ["LICENSE", "README.md", "license.js"])
        rmSync(join(dir, "node_modules/vite", name));
    }
  });
});
