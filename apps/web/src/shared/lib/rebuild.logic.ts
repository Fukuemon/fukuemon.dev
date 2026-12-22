import { runInNewContext } from "node:vm";

/**
 * 関数を文字列にして、別の context で作り直す。inline script に埋め込む関数が、外の名前を参照しないことをテストで確かめる。
 * 作り直した値が関数でなければ投げる。
 * @param context 作り直した関数から参照できる名前
 */
export function rebuild<F>(original: F, context: object = {}): F {
  const value: unknown = runInNewContext(`(${String(original)})`, context);
  const isRebuilt = (candidate: unknown): candidate is F => typeof candidate === "function";
  if (!isRebuilt(value)) throw new Error("関数を作り直せない");
  return value;
}
