import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { brotliDecompressSync } from "node:zlib";
import {
  buildSbom,
  computeNmId,
  computeOsId,
  hasGpl2Only,
  isCopyleft,
  normalizeLicense,
  parseApkInstalled,
  parseNpmLock,
  parseUnkernelThirdParty,
  renderNotice,
  resolveImagePaths,
  validateComponents,
} from "./unkernel-images.mts";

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

describe("ID とパス", () => {
  const hash = "a".repeat(8) + "b".repeat(56);

  test("os-id は版と SHA-256 の先頭 8 桁になる", () => {
    assert.deepEqual(computeOsId("node-24.13.0-r0", hash), {
      ok: true,
      value: "node-24.13.0-r0-aaaaaaaa",
    });
  });

  test("同じ入力から同じ ID ができ、内容が変わると ID が変わる", () => {
    const again = computeNmId(sha("lock"), sha("image"));
    assert.deepEqual(computeNmId(sha("lock"), sha("image")), again);
    assert.notDeepEqual(computeNmId(sha("lock"), sha("image2")), again);
    assert.equal(again.ok && again.value, `${sha("lock").slice(0, 8)}-${sha("image").slice(0, 8)}`);
  });

  test("SHA-256 の形でない値と使えない版を断る", () => {
    assert.equal(computeOsId("node-1", "zz").ok, false);
    assert.equal(computeOsId("///", hash).ok, false);
    assert.equal(computeNmId(hash, "short").ok, false);
  });

  test("不変パスを DesignDoc の配置どおりに解決する", () => {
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

  test("パスの区間にできない値を断る", () => {
    const base = { materialId: "m", osId: "o", nmId: "n", unkernelVersion: "v" };
    assert.equal(resolveImagePaths({ ...base, materialId: "../x" }).ok, false);
    assert.equal(resolveImagePaths({ ...base, osId: "a/b" }).ok, false);
    assert.equal(resolveImagePaths({ ...base, unkernelVersion: "" }).ok, false);
  });
});

describe("部品の取り出し", () => {
  test("apk のデータベースから名前、版、ライセンス、ソースを取る", () => {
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

  test("lock から依存を取り、ルートと別名の入れ子を扱う", () => {
    const result = parseNpmLock(LOCK);
    assert.ok(result.ok);
    assert.deepEqual(
      result.value.map((c) => c.name),
      ["vite", "@scope/pkg", "nested", "@esbuild/darwin-arm64"],
    );
    assert.equal(result.value[1]?.purl, "pkg:npm/%40scope/pkg@2.0.0");
  });

  test("installed で入っていない依存を除く", () => {
    const result = parseNpmLock(LOCK, { installed: (key) => !key.includes("darwin") });
    assert.ok(result.ok);
    assert.equal(
      result.value.some((c) => c.name.includes("darwin")),
      false,
    );
  });

  test("lock にライセンスが無いとき fallback の値を使い、無ければ欠落として検知する", () => {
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

  test("壊れた lock を断る", () => {
    assert.equal(parseNpmLock("{").ok, false);
    assert.equal(parseNpmLock("{}").ok, false);
  });

  test("THIRD-PARTY.md のカーネルの節から Linux と BusyBox を取り、GPL-2.0 を GPL-2.0-only にそろえる", () => {
    const result = parseUnkernelThirdParty(THIRD_PARTY, "0.3.0-261211-8c60aa6");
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

  test("カーネルの節が無い THIRD-PARTY.md を断る", () => {
    assert.equal(parseUnkernelThirdParty("# x\n", "1").ok, false);
  });

  test("ライセンスの正規化とコピーレフトの判定", () => {
    assert.equal(normalizeLicense("GPL-2.0"), "GPL-2.0-only");
    assert.equal(normalizeLicense("GPL-2.0+ AND MIT"), "GPL-2.0-or-later AND MIT");
    assert.equal(normalizeLicense("LGPL-2.1-or-later"), "LGPL-2.1-or-later");
    assert.equal(isCopyleft("MIT AND GPL-2.0-only"), true);
    assert.equal(isCopyleft("MIT"), false);
  });
});

describe("欠落の検知", () => {
  test("名前、版、ライセンス、ソースのどれが欠けても失敗し、必須の部品が無いときも失敗する", () => {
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

  test("GPL-2.0-only の有無を判定する", () => {
    assert.equal(hasGpl2Only([{ license: "MIT" }]), false);
    assert.equal(hasGpl2Only([{ license: "GPL-2.0-or-later" }]), false);
    assert.equal(hasGpl2Only([{ license: "MIT AND GPL-2.0-only" }]), true);
  });
});

describe("NOTICE.md と sbom.json", () => {
  const apk = parseApkInstalled(APK, "3.24");
  const components = apk.ok ? apk.value : [];
  const subject = { title: "OS", id: "node-1-aaaaaaaa", sourceNotes: ["補足"] };

  test("NOTICE.md はコピーレフトの部品を先に載せ、全部品を並べ、同じ入力で同じ文字列になる", () => {
    const notice = renderNotice(subject, components);
    assert.equal(notice, renderNotice(subject, [...components].reverse()));
    assert.match(notice, /コピーレフトのライセンスを含むものは 1 件/);
    assert.match(notice, /\| busybox \| 1\.37\.0-r20 \| GPL-2\.0-only \|/);
    assert.ok(
      notice.indexOf("## コピーレフトのライセンスを含む部品") < notice.indexOf("## すべての部品"),
    );
    for (const c of components) assert.ok(notice.includes(`| ${c.name} |`));
  });

  test("sbom.json は CycloneDX の形で、全部品のライセンスとソースを持ち、決定的である", () => {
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

  test("式のライセンスは expression にする", () => {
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

describe("CLI（モックの入力で全体を実行する）", () => {
  let dir;
  const run = (extra = []) =>
    execFileSync(
      process.execPath,
      [
        join(import.meta.dirname, "build-unkernel-images.mts"),
        "--out",
        join(dir, "out"),
        "--material-id",
        "node-demo",
        "--unkernel-version",
        "0.3.0-test",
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
    writeFileSync(join(dir, "apk-installed"), APK);
    writeFileSync(join(dir, "THIRD-PARTY.md"), THIRD_PARTY);
    mkdirSync(join(dir, "out"));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test("規定のパスに出力し、起点 JSON のサイズと SHA-256 が実ファイルと一致する", () => {
    const manifest = JSON.parse(run());
    assert.deepEqual(JSON.parse(read("node/node-demo.json").toString()), manifest);
    for (const entry of [manifest.os, manifest.nm, manifest.kernel]) {
      const bytes = read(entry.path);
      assert.equal(entry.size, bytes.byteLength);
      assert.equal(entry.sha256, sha(bytes));
    }
    assert.equal(manifest.os.path, `os/node/${manifest.osId}/pruned.erofs`);
    assert.equal(manifest.nm.path, `nm/node-demo/${manifest.nmId}/nm-pb.erofs`);
    assert.equal(manifest.kernel.path, "kernel/0.3.0-test/unkernel-smp.wasm");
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

  test("同じ入力で 2 回流すと同じ ID と同じ出力になる", () => {
    const first = run();
    const second = run();
    assert.equal(first, second);
  });

  test("必須の依存が lock に無いときは失敗する", () => {
    assert.throws(() => run(["--require-nm", "react"]), /必須の部品がない: react/);
  });

  test("ライセンスが欠けた lock では失敗する", () => {
    const broken = JSON.parse(LOCK);
    delete broken.packages["node_modules/vite"].license;
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify(broken));
    assert.throws(() => run(), /npm:vite: ライセンスが空/);
    writeFileSync(join(dir, "package-lock.json"), LOCK);
  });
});
