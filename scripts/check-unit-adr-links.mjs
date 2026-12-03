#!/usr/bin/env node
/**
 * 単位の ADR が、ドキュメントサイトに載る形で docs/adr/<単位>/ から指されているかを確認する（context/conventions.md の ADR）。
 * リポジトリのルートで実行する。単位は、Git で追跡している <単位>/adr/*.md から読み、docs/ の下は除く。
 * 終了コード: 0 は全ての ADR が載る、1 は載らない ADR か、先の無いシンボリックリンクか、ナビに無い単位がある
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, posix } from "node:path";

const root = process.cwd();
const NAV = "docs/adr/.nav.yml";

const tracked = execFileSync("git", ["ls-files", "-z", "--", "*/adr/*.md"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\0")
  .filter((f) => f && !f.startsWith("docs/") && /^(?:[^/]+\/){1,2}adr\/[^/]+\.md$/.test(f));

const units = new Map();
for (const file of tracked) {
  const unit = posix.dirname(posix.dirname(file));
  if (!units.has(unit)) units.set(unit, []);
  units.get(unit).push(posix.basename(file));
}

const errors = [];
const nav = existsSync(join(root, NAV)) ? readFileSync(join(root, NAV), "utf8") : "";

for (const [unit, names] of [...units].sort(([a], [b]) => a.localeCompare(b))) {
  const linkDir = `docs/adr/${unit}`;
  for (const name of names.sort()) {
    const link = `${linkDir}/${name}`;
    const target = realpathSync(join(root, unit, "adr", name));
    const stat = lstatSync(join(root, link), { throwIfNoEntry: false });
    if (!stat) errors.push(`${unit}/adr/${name}: ${link} にシンボリックリンクが無い`);
    else if (!stat.isSymbolicLink())
      errors.push(
        `${link}: シンボリックリンクではない。${unit}/adr/${name} を指すシンボリックリンクにする`,
      );
    else if (!existsSync(join(root, link)) || realpathSync(join(root, link)) !== target)
      errors.push(`${link}: ${unit}/adr/${name} を指していない`);
  }
  if (existsSync(join(root, linkDir))) {
    for (const name of readdirSync(join(root, linkDir)).sort()) {
      const link = `${linkDir}/${name}`;
      if (lstatSync(join(root, link)).isSymbolicLink() && !existsSync(join(root, link)))
        errors.push(`${link}: シンボリックリンクの先が無い`);
    }
  }
  if (!new RegExp(`^\\s*- ${unit.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}:\\s*$`, "m").test(nav))
    errors.push(`${unit}: ${NAV} に単位の項目が無い`);
}

if (errors.length) {
  console.error(
    `単位の ADR がドキュメントサイトに載らない（${errors.length} 件）\n${errors.map((e) => `  ${e}`).join("\n")}`,
  );
  process.exit(1);
}
console.log(`${units.size} 単位の ADR ${tracked.length} 本が、${NAV} と docs/adr/<単位>/ から載る`);
