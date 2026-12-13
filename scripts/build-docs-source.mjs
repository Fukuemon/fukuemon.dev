#!/usr/bin/env node
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const SOURCE_DIR = "docs";
export const OUT_DIR = ".docs-source";
export const GITHUB_REPO = "https://github.com/Fukuemon/fukuemon.dev";
export const GITHUB_REF = "develop";

const TABBED_EXTRA_CSS = "stylesheets/tabbed-extra.css";
// constraint: Zensical のテーマ CSS はタブ 20 番目までしか規則を持たないため、21 番目以降の不足分を生成する(2026-12-13 に zensical 0.1.1 と 0.1.6 のビルド出力で確認)
const THEME_TABBED_LIMIT = 20;

const toPosix = (p) => p.split(sep).join("/");

/**
 * root の下の SOURCE_DIR を、シンボリックリンクをたどって歩き、載せるファイルの一覧を返す。
 * placed は SOURCE_DIR からの位置、real はリンク先の実体の root からのパスである。
 */
export function collectPlaced(root, sourceDir = SOURCE_DIR) {
  const realRoot = realpathSync(root);
  const files = [];
  const dirs = [];
  const walk = (placedDir) => {
    const abs = join(root, sourceDir, placedDir);
    const realDir = toPosix(relative(realRoot, realpathSync(abs)));
    dirs.push({ placed: placedDir, real: realDir });
    for (const name of readdirSync(abs).sort()) {
      const placed = placedDir ? `${placedDir}/${name}` : name;
      const target = join(abs, name);
      if (statSync(target).isDirectory()) walk(placed);
      else files.push({ placed, real: toPosix(relative(realRoot, realpathSync(target))) });
    }
  };
  walk("");
  return { files, dirs };
}

/**
 * root からのパスから、載せた位置を引く表を作る。
 * 実体のパスと、sourceDir の下のシンボリックリンクのパスの両方で引ける。同じ実体を 2 か所に載せたときは、実体のパスでは名前の順で先の位置を使う。
 */
export function placementIndex({ files, dirs }, sourceDir = SOURCE_DIR) {
  const file = new Map();
  const dir = new Map();
  const under = (placed) => (placed ? `${sourceDir}/${placed}` : sourceDir);
  for (const f of files) file.set(under(f.placed), f.placed);
  for (const d of dirs) dir.set(under(d.placed), d.placed);
  for (const f of files) if (!file.has(f.real)) file.set(f.real, f.placed);
  for (const d of dirs) if (!dir.has(d.real)) dir.set(d.real, d.placed);
  return { file, dir };
}

const isRelative = (target) => target !== "" && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(target);

/**
 * 1 つのリンク先を書き換える。
 * from は、リンクを書いたファイルの実体の root からのパス、page は、そのファイルを載せた位置である。
 * 載せたファイルとディレクトリは、page からの相対パスにし、載せていない実在のファイルとディレクトリは GitHub の URL にする。
 * 実在しないリンク先は書き換えない。
 */
export function moveTarget(
  target,
  { from, page, index, kindOf, repo = GITHUB_REPO, ref = GITHUB_REF },
) {
  const bracket = /^<(.*)>$/.exec(target);
  if (bracket) return `<${moveTarget(bracket[1], { from, page, index, kindOf, repo, ref })}>`;
  if (!isRelative(target)) return target;
  const hash = target.indexOf("#");
  const path = hash === -1 ? target : target.slice(0, hash);
  const anchor = hash === -1 ? "" : target.slice(hash);
  let decoded;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return target;
  }
  const real = posix.normalize(posix.join(posix.dirname(from), decoded)).replace(/\/$/, "");
  if (real === ".." || real.startsWith("../")) return target;
  const kind = kindOf(real);
  if (!kind) return target;
  const placed = kind === "dir" ? index.dir.get(real) : index.file.get(real);
  if (placed !== undefined) {
    const moved = posix.relative(posix.dirname(page), placed) || ".";
    const tail = kind === "dir" && !moved.endsWith("/") ? "/" : "";
    return `${encodePath(moved)}${tail}${anchor}`;
  }
  return `${repo}/${kind === "dir" ? "tree" : "blob"}/${ref}/${encodePath(real)}${anchor}`;
}

const encodePath = (p) => p.replace(/[\s()<>%]/g, encodeURIComponent);

/** Markdown の本文のインラインのリンク、画像、参照の定義を書き換える。コードのブロックとコードスパンの中は書き換えない。 */
export function rewriteMarkdown(text, context) {
  let fence = null;
  return text
    .split("\n")
    .map((line) => {
      const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (
          open &&
          open[1][0] === fence[0] &&
          open[1].length >= fence.length &&
          line.trim() === open[1]
        )
          fence = null;
        return line;
      }
      if (open) {
        fence = open[1];
        return line;
      }
      const reference = /^( {0,3}\[(?!\^)[^\]]+\]:\s*)(\S+)(.*)$/.exec(line);
      if (reference) return `${reference[1]}${moveTarget(reference[2], context)}${reference[3]}`;
      const spans = [];
      return line
        .replace(/`[^`]*`/g, (span) => `\u0000${spans.push(span) - 1}\u0000`)
        .replace(
          /(!?\[[^\]]*\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g,
          (_, head, target, tail) => `${head}${moveTarget(target, context)}${tail}`,
        )
        .replace(/\u0000(\d+)\u0000/g, (_, i) => spans[Number(i)]);
    })
    .join("\n");
}

const measureIndent = (leading) => {
  let width = 0;
  for (const ch of leading) width += ch === "\t" ? 4 - (width % 4) : 1;
  return width;
};

const closeTabsAtOrAbove = (counts, minIndent) => {
  for (const indent of counts.keys()) if (indent >= minIndent) counts.delete(indent);
};

function maxTabbedGroupCount(text) {
  let fence = null;
  let max = 0;
  const counts = new Map();
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    if (fence) {
      const close = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) fence = null;
      continue;
    }
    const open = /^([ \t]*)(`{3,}|~{3,})(.*)$/.exec(line);
    if (open && !(open[2][0] === "`" && open[3].includes("`"))) {
      const indent = measureIndent(open[1]);
      closeTabsAtOrAbove(counts, indent - 3);
      fence = { char: open[2][0], len: open[2].length };
      continue;
    }
    if (/^[ \t]*$/.test(line)) continue;
    const [, leading, rest] = /^([ \t]*)(.*)$/.exec(line);
    const indent = measureIndent(leading);
    const tab = /^={3}(\+|\+!|!\+|!)? +"(.*?)" *$/.exec(rest);
    if (tab) {
      closeTabsAtOrAbove(counts, indent + 1);
      const next = tab[1]?.includes("!") ? 1 : (counts.get(indent) ?? 0) + 1;
      counts.set(indent, next);
      if (next > max) max = next;
    } else {
      closeTabsAtOrAbove(counts, indent - 3);
    }
  }
  return max;
}

function buildTabbedExtraCss(maxTabs) {
  if (maxTabs <= THEME_TABBED_LIMIT) {
    return "/* Zensical のテーマ CSS の 20 個上限を超えるタブがないため空 */\n";
  }
  const indices = Array.from(
    { length: maxTabs - THEME_TABBED_LIMIT },
    (_, i) => THEME_TABBED_LIMIT + 1 + i,
  );
  const joinSelectors = (fn) => indices.flatMap(fn).join(",\n");
  const contentSelectors = joinSelectors(
    (n) =>
      `.md-typeset .tabbed-set > input:nth-child(${n}):checked ~ .tabbed-content > :nth-child(${n})`,
  );
  const labelSelectors = joinSelectors(
    (n) =>
      `  .md-typeset .tabbed-set > input:nth-child(${n}):checked ~ .tabbed-labels > :nth-child(${n})`,
  );
  const borderSelectors = joinSelectors((n) => [
    `  .md-typeset .no-js .tabbed-set > input:nth-child(${n}):checked ~ .tabbed-labels > :nth-child(${n})`,
    `  .md-typeset [role="dialog"] .tabbed-set > input:nth-child(${n}):checked ~ .tabbed-labels > :nth-child(${n})`,
    `  .no-js .md-typeset .tabbed-set > input:nth-child(${n}):checked ~ .tabbed-labels > :nth-child(${n})`,
    `  [role="dialog"] .md-typeset .tabbed-set > input:nth-child(${n}):checked ~ .tabbed-labels > :nth-child(${n})`,
  ]);
  const focusSelectors = joinSelectors(
    (n) =>
      `.md-typeset .tabbed-set > input:nth-child(${n}).focus-visible ~ .tabbed-labels > :nth-child(${n})`,
  );
  const printRules = indices
    .map(
      (n) =>
        `  .md-typeset .tabbed-labels > label:nth-child(${n}),\n  .md-typeset .tabbed-block:nth-child(${n}) {\n    order: ${n};\n  }`,
    )
    .join("\n");
  return [
    `${contentSelectors} {\n  display: block;\n}`,
    `@media screen {\n${labelSelectors} {\n    font-weight: 500;\n    color: var(--md-default-fg-color);\n  }\n\n${borderSelectors} {\n    border-color: var(--md-default-fg-color);\n  }\n}`,
    `${focusSelectors} {\n  color: var(--md-accent-fg-color);\n}`,
    `@media print {\n${printRules}\n}`,
    "",
  ].join("\n\n");
}

function writeIfChanged(dest, content) {
  if (existsSync(dest) && readFileSync(dest).equals(content)) return;
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, content);
}

/** root の SOURCE_DIR を、リンクを書き換えた写しとして outDir に書き、21 番目以降のタブ用 CSS も生成して、写したファイルの数と、たどった実体のディレクトリを返す。 */
export function buildSource(
  root,
  { sourceDir = SOURCE_DIR, outDir = OUT_DIR, repo = GITHUB_REPO, ref = GITHUB_REF } = {},
) {
  const collected = collectPlaced(root, sourceDir);
  const index = placementIndex(collected, sourceDir);
  const kindOf = (real) => {
    const abs = join(root, real);
    if (!existsSync(abs)) return undefined;
    return statSync(abs).isDirectory() ? "dir" : "file";
  };
  const out = join(root, outDir);
  const wanted = new Set();
  let maxTabs = 0;
  for (const { placed, real } of collected.files) {
    const dest = join(out, placed);
    wanted.add(dest);
    const body = readFileSync(join(root, real));
    let next = body;
    if (placed.endsWith(".md")) {
      const text = body.toString("utf8");
      maxTabs = Math.max(maxTabs, maxTabbedGroupCount(text));
      next = Buffer.from(
        rewriteMarkdown(text, {
          from: real,
          page: placed,
          index,
          kindOf,
          repo,
          ref,
        }),
      );
    }
    writeIfChanged(dest, next);
  }
  const tabbedCssDest = join(out, TABBED_EXTRA_CSS);
  wanted.add(tabbedCssDest);
  writeIfChanged(tabbedCssDest, Buffer.from(buildTabbedExtraCss(maxTabs)));
  if (existsSync(out)) removeStale(out, wanted);
  const realDirs = [
    ...new Set(
      collected.dirs.map((d) => d.real).concat(collected.files.map((f) => posix.dirname(f.real))),
    ),
  ];
  return { count: collected.files.length, realDirs };
}

function removeStale(dir, wanted) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) {
      removeStale(abs, wanted);
      if (!readdirSync(abs).length) rmSync(abs, { recursive: true });
    } else if (!wanted.has(abs)) rmSync(abs);
  }
}

function serve(root) {
  const outAbs = resolve(root, OUT_DIR);
  const watched = new Set();
  let timer;
  const follow = (realDirs) => {
    for (const dir of realDirs) {
      const abs = resolve(root, dir);
      if (abs === outAbs || abs.startsWith(`${outAbs}${sep}`) || watched.has(abs)) continue;
      watched.add(abs);
      watch(abs, rebuild);
    }
  };
  const rebuild = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        follow(buildSource(root).realDirs);
      } catch (e) {
        console.error(e.message);
      }
    }, 100);
  };
  follow(buildSource(root).realDirs);
  const child = spawn("uv", ["run", "--frozen", "zensical", "serve", "-f", "zensical.toml"], {
    cwd: root,
    stdio: "inherit",
  });
  child.on("error", (e) => {
    console.error(`zensical serve を起動できない: ${e.message}`);
    process.exit(1);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => process.exit(code ?? 0));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (process.argv.includes("--serve")) serve(root);
  else console.log(`${OUT_DIR}/ に ${buildSource(root).count} 件を写した`);
}
