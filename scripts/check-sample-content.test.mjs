import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./check-sample-content.mts", import.meta.url));

void describe("本番の出力のサンプル記事の確認", () => {
  let dist;
  const write = (path, text) => {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), text);
  };
  const run = () => spawnSync(process.execPath, [SCRIPT, dist], { encoding: "utf8" });

  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), "sample-content-"));
  });
  afterEach(() => rmSync(dist, { recursive: true, force: true }));

  void test("サンプルでない記事だけの出力は通す", () => {
    write("index.html", "<p>トップ</p>");
    write("articles/real/index.html", "<p>本番の記事</p>");
    assert.equal(run().status, 0);
  });

  void test("中身の参照と、ファイルのパスの両方を失敗にする", () => {
    write("index.html", "<p>トップ</p>");
    write("rss.xml", "<link>https://fukuemon.dev/articles/article-elements/a</link>");
    write("og/articles/article-elements/a.png", "png");
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /rss\.xml/);
    assert.match(result.stderr, /og\/articles\/article-elements\/a\.png/);
  });

  void test("ビルドの出力でないディレクトリは失敗にする", () => {
    assert.equal(run().status, 1);
  });
});
