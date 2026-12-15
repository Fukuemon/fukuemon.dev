import type { PickName, SettingName, SettingsChange } from "../../shared/site-settings/settings";

/** `html` の `dataset`。設定の値は、全てのページの `head` の inline script が書く */
type SettingsDataset = Readonly<Record<string, string | undefined>>;

const SETTING_NAMES: readonly SettingName[] = ["motion", "garden"];
const PICK_NAMES: readonly PickName[] = ["season", "time"];

/** スイッチの `data-setting` を、オンとオフの設定の名前にする。名前でなければ `undefined` を返す */
export const settingNameOf = (value: string | undefined): SettingName | undefined =>
  SETTING_NAMES.find((name) => name === value);

/** 帯の `data-pick` を、値を選ぶ設定の名前にする。名前でなければ `undefined` を返す */
export const pickNameOf = (value: string | undefined): PickName | undefined =>
  PICK_NAMES.find((name) => name === value);

/** スイッチがオンか。`off` のほかはオンとみなす */
export const isSwitchOn = (dataset: SettingsDataset, name: SettingName): boolean =>
  dataset[name] !== "off";

/** 帯のボタンの値が、選んだ値か。選んだ値は `data-<名前>-setting` から読み、無ければ `auto` とみなす */
export const isPicked = (
  dataset: SettingsDataset,
  name: PickName,
  value: string | undefined,
): boolean => (dataset[`${name}Setting`] ?? "auto") === value;

/** 「イントロをもう一度見る」を使えるか。アニメーションと 3D 表示がどちらもオンのときに使える */
export const canReplayIntro = (dataset: SettingsDataset): boolean =>
  isSwitchOn(dataset, "motion") && isSwitchOn(dataset, "garden");

/** スイッチを押したときに送る変更。今の値の逆にする */
export const switchChangeOf = (dataset: SettingsDataset, name: SettingName): SettingsChange => ({
  name,
  on: !isSwitchOn(dataset, name),
});
