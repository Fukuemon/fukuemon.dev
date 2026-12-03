#!/usr/bin/env node
/**
 * 単位の ADR が、ドキュメントサイトに載る形で docs/adr/<単位>/ から指されているかを確認する（context/conventions.md の ADR）。
 * 単位は、adr/ の 1 つ上までのパス（1 階層か 2 階層。例: infra、apps/web）である。Git で無視していない、単位の adr/ の直下の .md を読み、docs/ の下は除く。index.md も対象にする。
 * ナビは、docs/adr/.nav.yml に単位の項目の行（- <単位>:）があるかだけを見る。
 * 終了コード: 0 は規則どおり、1 は規則と違う載せ方か、先の無いシンボリックリンクか、ナビに無い単位がある
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const NAV = "docs/adr/.nav.yml";

const listed = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*/adr/*.md"],
  { cwd: root, encoding: "utf8" },
)
  .split("\0")
  .filter(
    (f) =>
      f &&
      !f.startsWith("docs/") &&
      /^(?:[^/]+\/){1,2}adr\/[^/]+\.md$/.test(f) &&
      existsSync(join(root, f)),
  );
const files = [...new Set(listed)];

const units = new Map();
for (const file of files) {
  const unit = posix.dirname(posix.dirname(file));
  if (!units.has(unit)) units.set(unit, []);
  units.get(unit).push(posix.basename(file));
}

const errors = [];
if (!units.size) errors.push("単位の adr/ に ADR が 1 本も見つからない");

const navPath = join(root, NAV);
const nav = existsSync(navPath) ? readFileSync(navPath, "utf8") : undefined;
if (nav === undefined) errors.push(`${NAV} が無い`);

for (const [unit, names] of [...units].sort(([a], [b]) => a.localeCompare(b))) {
  const linkDir = `docs/adr/${unit}`;
  for (const name of names.sort()) {
    const link = `${linkDir}/${name}`;
    const target = realpathSync(join(root, unit, "adr", name));
    const stat = lstatSync(join(root, link), { throwIfNoEntry: false });
    if (!stat) errors.push(`${unit}/adr/${name}: ${link} にシンボリックリンクが無い`);
    else if (!stat.isSymbolicLink())
      errors.push(
        `${link}: ファイルごとのシンボリックリンクではない。${unit}/adr/${name} を指すシンボリックリンクにする`,
      );
    else if (!existsSync(join(root, link)) || realpathSync(join(root, link)) !== target)
      errors.push(`${link}: ${unit}/adr/${name} を指していない`);
  }
  const escaped = unit.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  if (nav !== undefined && !new RegExp(`^\\s*- ${escaped}:\\s*$`, "m").test(nav))
    errors.push(`${unit}: ${NAV} に単位の項目が無い`);
}

const walk = (dir) => {
  for (const name of readdirSync(join(root, dir)).sort()) {
    const path = `${dir}/${name}`;
    const stat = lstatSync(join(root, path));
    if (stat.isSymbolicLink()) {
      if (!existsSync(join(root, path))) errors.push(`${path}: シンボリックリンクの先が無い`);
    } else if (stat.isDirectory()) walk(path);
  }
};
if (existsSync(join(root, "docs/adr"))) walk("docs/adr");

if (errors.length) {
  console.error(
    `単位の ADR の載せ方が規則と違う（${errors.length} 件）\n${errors.map((e) => `  ${e}`).join("\n")}`,
  );
  process.exit(1);
}
console.log(
  `${units.size} 単位の adr/ の ${files.length} ファイルが、${NAV} と docs/adr/<単位>/ から載る`,
);
