import {
  seasonOf,
  timeOfDayOf,
  type Season,
  type SeasonTime,
  type TimeOfDay,
} from "../../domain/season";
import { takeFirstVisit, type SeenStore } from "./visit.adapter";
import { INTRO_PARAM, SETTINGS_CHANGE } from "../../shared/site-settings/settings";

type StageRoot = {
  readonly dataset: DOMStringMap;
  readonly classList: Pick<DOMTokenList, "add" | "remove" | "contains">;
};

/** 端末の日付と時刻の代わりに使う、季節と時間帯 */
type StageOverride = Partial<SeasonTime>;

/** `applyStage` が読むページと端末の値。inline script では、`document` や `localStorage` から作る */
export type StageEnv = {
  readonly root: StageRoot;
  readonly now: Date;
  readonly override: StageOverride;
  /** 設定の面の「イントロをもう一度見る」から開いた。inline script では、URL の引数 `intro` があるか */
  readonly introAgain: boolean;
  /** ハイコントラストで表示している。inline script では `matchMedia("(forced-colors: active)")` */
  readonly forcedColors: boolean;
  readonly storage: () => SeenStore;
  /** 場面のバンドルを読み込む。失敗したら、渡した関数を呼ぶ。バンドルが無いときは null */
  readonly load: ((onError: () => void) => void) | null;
  /** 墨の絵と署名のファイルを読み込む。失敗したら、渡した関数を呼ぶ。イントロを出すときだけ呼ぶ。ファイルが無いときは null */
  readonly loadInk: ((onError: () => void) => void) | null;
  /** 渡した関数を、渡したミリ秒の後に 1 回呼ぶ。inline script では `setTimeout` */
  readonly later: (fn: () => void, ms: number) => void;
};

type StageFns = {
  readonly seasonOf: typeof seasonOf;
  readonly timeOfDayOf: typeof timeOfDayOf;
  readonly takeFirstVisit: typeof takeFirstVisit;
};

/**
 * 季節と時間帯を `html` の `data-season` と `data-time` に書き、最初の訪問かを記録する。
 * 季節と時間帯は、URL の引数（開発のビルドだけ）、表示の設定で選んだ値（`data-season-setting` と `data-time-setting`）、端末の日付と時刻の順に優先する。
 * 庭の表示の設定（`data-garden`）が `off` のときと、場面のバンドルが無いときは、庭を出さない。記録は、庭を出すかに関わらず書く。
 * 庭を出すときは class `stage-on` を付けて、場面のバンドルを読み込む。
 * 最初の訪問か、「イントロをもう一度見る」から開いたときは、アニメーションの設定（`data-motion`）が `off` でなく、ハイコントラストでもなければ class `intro` も付け、墨の絵と署名のファイルを読み込む。墨の絵と署名のファイルが無いときは、`intro` を付けない。
 * ハイコントラストでは舞台を全て消すので、`intro` を付けない。
 * 設定の属性は、全てのページの `head` の inline script（`shared/site-settings/settings.ts`）が先に書いている。
 * 場面のバンドルの読み込みに失敗したときと、6 秒の後に場面の準備（class `scene-ready`）ができていないときは、付けた class を外し、ふつうのページに戻す。記録は戻さない。
 * 墨の絵と署名のファイルの読み込みの失敗が、class `intro` があるうちに届いたときと、6 秒の後に場面の準備ができていて墨の絵が届いていない（class `ink-ready` が無い）ときは、class `ink-failed` を付ける。場面のバンドルが、この class を読み、庭を止めて、ふつうのページに戻す。
 * 通信が応答を返さずに止まると、読み込みの失敗が届かないので、6 秒で打ち切る。
 * 場面の組み立てはメインスレッドを空けながら進むので、6 秒の時点で組み立ての途中（class `scene-building`）なら判定せず、100ms ごとに確かめて、組み立てが終わってから判定する。
 *
 * `head` の inline script に文字列にして埋め込むので、この関数の外の名前を参照しない。
 */
export function applyStage(env: StageEnv, fns: StageFns): void {
  const sceneTimeoutMs = 6000;
  const buildPollMs = 100;
  const root = env.root;
  const pickedSeason = root.dataset["seasonSetting"];
  const pickedTime = root.dataset["timeSetting"];
  root.dataset["season"] =
    env.override.season ??
    (pickedSeason && pickedSeason !== "auto" ? pickedSeason : fns.seasonOf(env.now));
  root.dataset["time"] =
    env.override.time ??
    (pickedTime && pickedTime !== "auto" ? pickedTime : fns.timeOfDayOf(env.now));
  const first = fns.takeFirstVisit(env.storage);
  const load = env.load;
  if (root.dataset["garden"] === "off" || !load) return;
  root.classList.add("stage-on");
  const wantsIntro =
    (first || env.introAgain) && root.dataset["motion"] !== "off" && !env.forcedColors;
  const ink = wantsIntro && env.loadInk ? env.loadInk : null;
  if (ink) root.classList.add("intro");
  const plain = () => root.classList.remove("stage-on", "intro");
  load(plain);
  if (ink)
    ink(() => {
      if (root.classList.contains("intro")) root.classList.add("ink-failed");
    });
  const judge = () => {
    if (root.classList.contains("scene-building")) env.later(judge, buildPollMs);
    else if (!root.classList.contains("scene-ready")) plain();
    else if (ink && root.classList.contains("intro") && !root.classList.contains("ink-ready"))
      root.classList.add("ink-failed");
  };
  env.later(judge, sceneTimeoutMs);
}

/**
 * URL の引数 `season` と `time` から、端末の日付と時刻の代わりに使う値を読む。決めた値のほかは無視する。
 *
 * 開発のビルドの inline script にだけ文字列にして埋め込むので、この関数の外の名前を参照しない。
 */
export function readOverride(search: string): StageOverride {
  const q = new URLSearchParams(search);
  const seasons: readonly Season[] = ["spring", "summer", "autumn", "winter"];
  const times: readonly TimeOfDay[] = ["morning", "day", "evening", "night"];
  const season = seasons.find((v) => v === q.get("season"));
  const time = times.find((v) => v === q.get("time"));
  return {
    ...(season ? { season } : {}),
    ...(time ? { time } : {}),
  };
}

/**
 * トップの `head` に置く inline script の中身を作る。
 * `dev` が true のとき（開発のビルド）だけ、URL の引数を読む処理を入れる。`bundle` を渡さないときは、庭を出さない。
 * バンドルは module の script で読み込む。開発のサーバーはバンドルを ES モジュールのまま配り、本番のビルドも ES モジュールの worker の形で出すためである。
 * URL の引数 `intro` は、読んだ後に URL から消す。読み込み直したときに、イントロをまた流さないためである。
 * 庭を出していないトップで、表示の設定で庭の表示をオンにしたときは、読み込み直して庭を出す。庭を出すかは、描く前のこのスクリプトが決めるためである。
 * 庭を出しているトップで季節か時間帯を選んだときも、読み込み直す。場面の色と木は、組み立てるときに決めるためである。
 */
export function stageScript({
  dev,
  bundle,
  ink,
}: {
  dev: boolean;
  bundle?: string;
  ink?: string;
}): string {
  const override = dev ? `(${readOverride.toString()})(location.search)` : "{}";
  const loader = (url: string) =>
    `function(e){var s=document.createElement("script");s.type="module";s.src=${JSON.stringify(url).replace(/</g, "\\u003c")};s.onerror=e;document.head.appendChild(s)}`;
  const load = bundle ? loader(bundle) : "null";
  const loadInk = ink ? loader(ink) : "null";
  return (
    `(function(){var q=new URLSearchParams(location.search),p=${JSON.stringify(INTRO_PARAM)},introAgain=q.has(p);` +
    `(${applyStage.toString()})({root:document.documentElement,now:new Date,override:${override},` +
    `introAgain:introAgain,forcedColors:matchMedia("(forced-colors: active)").matches,storage:function(){return localStorage},load:${load},loadInk:${loadInk},later:function(f,m){setTimeout(f,m)}},` +
    `{seasonOf:${seasonOf.toString()},timeOfDayOf:${timeOfDayOf.toString()},takeFirstVisit:${takeFirstVisit.toString()}});` +
    `if(introAgain){var u=new URL(location.href);u.searchParams.delete(p);history.replaceState(history.state,"",u)}` +
    `var root=document.documentElement;root.addEventListener(${JSON.stringify(SETTINGS_CHANGE)},function(e){var d=e.detail,on=root.classList.contains("stage-on");if((d.name==="garden"&&d.on&&!on)||(!("on" in d)&&on))location.reload()})})()`
  );
}
