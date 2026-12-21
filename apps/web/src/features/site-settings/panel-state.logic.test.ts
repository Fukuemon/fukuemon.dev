import { describe, expect, it } from "vitest";
import {
  canReplayIntro,
  isPicked,
  isSwitchOn,
  pickNameOf,
  settingNameOf,
  switchChangeOf,
} from "./panel-state.logic";

describe("settingNameOf と pickNameOf", () => {
  it.each(["motion", "garden"] as const)("%s は、オンとオフの設定の名前である", (value) => {
    expect(settingNameOf(value)).toBe(value);
    expect(pickNameOf(value)).toBeUndefined();
  });

  it.each(["season", "time"] as const)("%s は、値を選ぶ設定の名前である", (value) => {
    expect(pickNameOf(value)).toBe(value);
    expect(settingNameOf(value)).toBeUndefined();
  });

  it.each([undefined, "", "Motion", "seasonSetting"])("%s は、どちらの名前でもない", (value) => {
    expect(settingNameOf(value)).toBeUndefined();
    expect(pickNameOf(value)).toBeUndefined();
  });
});

describe("isSwitchOn", () => {
  it.each([
    ["on", true],
    ["off", false],
    [undefined, true],
  ])("data-motion が %s ならオンは %s", (value, expected) => {
    expect(isSwitchOn({ motion: value }, "motion")).toBe(expected);
  });
});

describe("isPicked", () => {
  it("data-season-setting の値と同じボタンを選んだとみなす", () => {
    const dataset = { seasonSetting: "autumn" };
    expect(isPicked(dataset, "season", "autumn")).toBe(true);
    expect(isPicked(dataset, "season", "auto")).toBe(false);
  });

  it("値が無いときは auto のボタンを選んだとみなす", () => {
    expect(isPicked({}, "time", "auto")).toBe(true);
    expect(isPicked({}, "time", "night")).toBe(false);
  });

  it("ボタンに値が無いときは、選んでいない", () => {
    expect(isPicked({}, "time", undefined)).toBe(false);
  });
});

describe("canReplayIntro", () => {
  it.each([
    [{ motion: "on", garden: "on" }, true],
    [{}, true],
    [{ motion: "off", garden: "on" }, false],
    [{ motion: "on", garden: "off" }, false],
  ])("%o では %s", (dataset, expected) => {
    expect(canReplayIntro(dataset)).toBe(expected);
  });
});

describe("switchChangeOf", () => {
  it("オンのスイッチを押すと、オフにする変更を返す", () => {
    expect(switchChangeOf({ garden: "on" }, "garden")).toStrictEqual({ name: "garden", on: false });
  });

  it("オフのスイッチを押すと、オンにする変更を返す", () => {
    expect(switchChangeOf({ motion: "off" }, "motion")).toStrictEqual({ name: "motion", on: true });
  });
});
