/**
 * 作業ディレクトリの変更を、相対パスを JSON の文字列にした 1 行ずつで標準出力に書く。
 * node_modules の下は、パッケージのディレクトリより深くを見ない。監視の数が数千になるためである。
 */
const fs = require("node:fs");
const path = require("node:path");

const root = process.argv[2];
const watched = new Map();

const skips = (relative) => {
  const parts = relative.split("/");
  const at = parts.indexOf("node_modules");
  if (at === -1) return false;
  return parts.length - at - 1 > (parts[at + 1]?.startsWith("@") ? 1 : 0);
};

const watch = (relative) => {
  if (skips(relative)) return;
  const directory = path.join(root, relative);
  try {
    // constraint: 消してすぐ作り直したディレクトリは、同じ名前で inode が変わる。古い監視は新しいディレクトリを見ない
    const { ino } = fs.lstatSync(directory);
    const known = watched.get(relative);
    if (known?.ino === ino) return;
    known?.watcher.close();
    const watcher = fs.watch(directory, (_, name) => {
      if (name === null) return;
      const changed = relative === "" ? String(name) : `${relative}/${name}`;
      process.stdout.write(`${JSON.stringify(changed)}\n`);
      scan(changed);
    });
    watcher.on("error", () => {
      watcher.close();
      if (watched.get(relative)?.watcher === watcher) watched.delete(relative);
    });
    watched.set(relative, { watcher, ino });
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) watch(relative === "" ? entry.name : `${relative}/${entry.name}`);
    }
  } catch {
    // constraint: 監視を足す前に消えたディレクトリは、見ない
  }
};

const scan = (relative) => {
  try {
    if (fs.lstatSync(path.join(root, relative)).isDirectory()) watch(relative);
  } catch {
    for (const [key, { watcher }] of watched) {
      if (key === relative || key.startsWith(`${relative}/`)) {
        watcher.close();
        watched.delete(key);
      }
    }
  }
};

watch("");
// constraint: このプロセスが起動するまでの変更は監視できないので、始めたことを知らせて読み直させる
process.stdout.write(`${JSON.stringify({ watching: true })}\n`);
