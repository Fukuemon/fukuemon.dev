import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url));
const read = (relative) => readFileSync(path(relative), "utf8");
const SITE_ICON = "apps/web/public/favicon.svg";

const assertSiteIcon = (relative) =>
  assert.equal(realpathSync(path(relative)), realpathSync(path(SITE_ICON)));

describe("サイトの本体と同じアイコン", () => {
  test("プレイグラウンドの public/favicon.svg は、サイトの本体のアイコンを指す", () => {
    assertSiteIcon("apps/playground/public/favicon.svg");
  });

  test("プレイグラウンドの全てのページが、アイコンを指定する", () => {
    const pages = readdirSync(path("apps/playground"))
      .map((name) => `apps/playground/${name}/index.html`)
      .filter((page) => existsSync(path(page)));
    assert.notEqual(pages.length, 0);
    const missing = pages.filter(
      (page) =>
        !read(page).includes('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />'),
    );
    assert.deepEqual(missing, []);
  });

  test("文書のサイトは、サイトの本体のアイコンを指定する", () => {
    assert.match(read("zensical.toml"), /^favicon = "images\/favicon\.svg"$/m);
    assertSiteIcon("docs/images/favicon.svg");
  });

  test("文書のサイトの /favicon.ico は、アイコンを指定しないページにも同じアイコンを返す", () => {
    assert.match(
      read("apps/docs-site/public/_redirects"),
      /^\/favicon\.ico \/images\/favicon\.svg 200$/m,
    );
    assert.match(read("apps/docs-site/package.json"), /apps\/docs-site\/public\/_redirects/);
  });

  test("カタログは、サイトの本体のアイコンを配る", () => {
    assert.match(
      read("packages/ui/.storybook/main.ts"),
      /from: "\.\.\/\.\.\/\.\.\/apps\/web\/public\/favicon\.svg", to: "\/favicon\.svg"/,
    );
  });
});
