/** 実行環境の中の Node が動かす、DB の中継のプロセス。1 つ目の引数のパスで待ち受け、標準入出力でページとつなぐ。 */
import { startRelay } from "./server";

const path = process.argv[2];
if (path === undefined) throw new Error("待ち受けるソケットのパスがない");
await startRelay({
  path,
  input: process.stdin,
  write: (text) => process.stdout.write(text),
});
