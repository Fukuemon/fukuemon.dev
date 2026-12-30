/** オンとオフで切り替える設定の名前の一覧 */
export const SETTING_NAMES = ["motion", "garden"] as const;

/** オンとオフで切り替える設定の名前。`html` の `data-<名前>` と、`localStorage` の `fd-<名前>` に書く */
export type SettingName = (typeof SETTING_NAMES)[number];

/** 値を 1 つ選ぶ設定の名前の一覧 */
export const PICK_NAMES = ["season", "time"] as const;

/** 値を 1 つ選ぶ設定の名前。`html` の `data-<名前>-setting` と、`localStorage` の `fd-<名前>` に書く */
export type PickName = (typeof PICK_NAMES)[number];

/** 選ぶ設定ごとの、選べる値と画面の名前。並びは画面の帯の順である */
export const PICK_CHOICES = {
  season: [
    { value: "auto", label: "自動" },
    { value: "spring", label: "春" },
    { value: "summer", label: "夏" },
    { value: "autumn", label: "秋" },
    { value: "winter", label: "冬" },
  ],
  time: [
    { value: "auto", label: "自動" },
    { value: "morning", label: "朝" },
    { value: "day", label: "昼" },
    { value: "evening", label: "夕" },
    { value: "night", label: "夜" },
  ],
} as const satisfies { [N in PickName]: readonly { value: string; label: string }[] };

/** 選ぶ設定の値。`auto` は、端末の日付と時刻で決める */
export type PickValue<N extends PickName> = (typeof PICK_CHOICES)[N][number]["value"];

type SettingStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type SettingsRoot = {
  readonly dataset: DOMStringMap;
};

/** 設定を書き換えたときに `html` の要素へ送るイベントの名前。トップの庭の場面と、トップの `head` の inline script が受ける */
export const SETTINGS_CHANGE = "fd-settings-change";

/** 設定の面の要素の id。歯車のボタンの `popovertarget` が指す */
export const SITE_SETTINGS_ID = "site-settings";

/** 設定の面の「イントロをもう一度見る」が、トップを開く URL に付ける引数の名前 */
export const INTRO_PARAM = "intro";

/** 設定の 1 件の変更。切り替えの設定は `on`、選ぶ設定は `value` を持つ。 */
export type SettingsChange =
  | { readonly name: SettingName; readonly on: boolean }
  | { readonly [N in PickName]: { readonly name: N; readonly value: PickValue<N> } }[PickName];

/**
 * 設定の面のボタンの `data-value` から、送る変更を作る。
 * 今の値は `root` の `data-<名前>-setting` から読み、無ければ `auto` とみなす。
 * 選べない値、`undefined`、今の値と同じ値では `undefined` を返す。同じ値で読み込み直さないためである
 */
export function pickChangeOf(
  root: SettingsRoot,
  name: PickName,
  value: string | undefined,
): SettingsChange | undefined {
  if (value === undefined) return undefined;
  const change = { name, value };
  if (!isPickChange(change) || (root.dataset[`${name}Setting`] ?? "auto") === value)
    return undefined;
  return change;
}

/** 値が、name の一覧にある選べる値かを返す */
function isPickChange(change: {
  name: PickName;
  value: string;
}): change is Extract<SettingsChange, { name: PickName }> {
  const choices: readonly { readonly value: string }[] = PICK_CHOICES[change.name];
  return choices.some((c) => c.value === change.value);
}

/**
 * 保存した設定を読み、`html` に書く。
 * オンとオフの設定は `data-motion` と `data-garden` に `on` か `off` を書く。保存していないときは、OS の動きを減らす設定なら `off`、ほかは `on` にする。
 * 季節と時間帯は `data-season-setting` と `data-time-setting` に、選んだ値か `auto` を書く。保存していないときと、決めた値のほかは `auto` にする。
 * `localStorage` に触れるだけで例外を投げるブラウザがあるので、取り出す関数で受け取り、読めないときは保存していない扱いにする。
 *
 * 全てのページの `head` の inline script に文字列にして埋め込むので、この関数の外の名前を参照しない。
 */
export function applySettings(
  root: SettingsRoot,
  storage: () => Pick<Storage, "getItem">,
  reducedMotion: boolean,
): void {
  const read = (key: string): string | null => {
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  };
  const switches: readonly SettingName[] = ["motion", "garden"];
  for (const name of switches) {
    const saved = read(`fd-${name}`);
    root.dataset[name] = saved === "on" || saved === "off" ? saved : reducedMotion ? "off" : "on";
  }
  const allowed: { readonly [N in PickName]: readonly Exclude<PickValue<N>, "auto">[] } = {
    season: ["spring", "summer", "autumn", "winter"],
    time: ["morning", "day", "evening", "night"],
  };
  for (const name of ["season", "time"] as const) {
    const saved = read(`fd-${name}`);
    root.dataset[`${name}Setting`] =
      saved !== null && allowed[name].some((value) => value === saved) ? saved : "auto";
  }
}

/**
 * 全てのページの `head` に置く inline script の中身を作る。描く前に設定を `html` に書く。
 * 戻る操作でブラウザがページを復元したときは、ほかのページで保存したアニメーションの値だけを当て直し、{@link SETTINGS_CHANGE} を送る。
 * 読めないとき、値が無いとき、このページの値を保存できていないときは、このページの値を残す。
 */
export function settingsScript(): string {
  return `(${applySettings.toString()})(document.documentElement,function(){return localStorage},matchMedia("(prefers-reduced-motion: reduce)").matches);
addEventListener("pageshow",function(event){
if(!event.persisted)return;
var root=document.documentElement;
if(root.dataset.motionUnsaved!==undefined)return;
var saved;
try{saved=localStorage.getItem("fd-motion")}catch(error){return}
if((saved!=="on"&&saved!=="off")||saved===root.dataset.motion)return;
root.dataset.motion=saved;
root.dispatchEvent(new CustomEvent(${JSON.stringify(SETTINGS_CHANGE)},{detail:{name:"motion",on:saved==="on"}}))
})`;
}

/**
 * 設定を `html` に書き、`localStorage` に保存し、`html` の要素に {@link SETTINGS_CHANGE} を送る。
 * 季節と時間帯を `auto` に戻したときは、保存した値を消す。
 * 保存できない端末でも、開いているページには当てる。
 * 保存に失敗した設定は `html` の `data-<名前>-unsaved` に印を付け、保存できたら消す。
 */
export function changeSetting(
  root: SettingsRoot & Pick<EventTarget, "dispatchEvent">,
  storage: () => SettingStore,
  change: SettingsChange,
): void {
  const key = `fd-${change.name}`;
  const value = "on" in change ? (change.on ? "on" : "off") : change.value;
  if ("on" in change) root.dataset[change.name] = value;
  else root.dataset[`${change.name}Setting`] = value;
  try {
    if (value === "auto") storage().removeItem(key);
    else storage().setItem(key, value);
    delete root.dataset[`${change.name}Unsaved`];
  } catch {
    // 保存できない端末では、開いているページにだけ当てる。
    root.dataset[`${change.name}Unsaved`] = "";
  }
  root.dispatchEvent(new CustomEvent<SettingsChange>(SETTINGS_CHANGE, { detail: change }));
}
