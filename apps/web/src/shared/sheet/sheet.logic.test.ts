import { describe, expect, it } from "vitest";
import { closesOnRelease } from "./sheet.logic";

describe("面を引いて離したとき", () => {
  it.each([
    ["高さの半分までは戻る", 150, 0, false],
    ["高さの半分を超えると閉じる", 151, 0, true],
    ["短くても下へ速く払うと閉じる", 20, 600, true],
    ["長く引いても上へ速く戻すと戻る", 250, -600, false],
    ["ゆっくりした下向きの速さは先の位置に足す", 100, 400, true],
  ] as const)("%s", (_, dy, velocity, expected) => {
    expect(closesOnRelease(dy, 300, velocity)).toBe(expected);
  });
});
