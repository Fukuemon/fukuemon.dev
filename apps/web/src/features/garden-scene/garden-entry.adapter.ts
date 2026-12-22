import { startGarden, type Garden } from "./garden.adapter";
import { runIntro } from "./garden-intro.adapter";
import { wireNav } from "./garden-nav.adapter";
import { STATIONS } from "../../domain/layout";
import { SETTINGS_CHANGE } from "../../shared/site-settings/settings";
import { isSeason, isTimeOfDay } from "../../domain/season";

const root = document.documentElement;
const wiring = new AbortController();
const on = { signal: wiring.signal };

/** 庭の操作を外し、ふつうのページに戻す。庭を描けないときと、設定で庭の表示をオフにしたときに呼ぶ */
function leave(cards: readonly HTMLElement[]): void {
  wiring.abort();
  for (const el of cards) el.classList.remove("is-current");
  root.classList.remove("stage-on", "intro", "enter", "scene-ready", "garden-ready", "no-anim");
}

/** 和紙の文、ヘッダー、庭の中のボタンを出し、和紙の間を移れるようにする */
function reveal(garden: Garden, cards: readonly HTMLElement[]): void {
  wireNav(garden, cards, wiring.signal);
  root.classList.add("garden-ready");
}

/**
 * 表示の設定に合わせる。アニメーションがオフの間は、カメラを動かさずに切り替え、ポインタに合わせて揺らさない。
 * 庭の表示をオフにしたら、ふつうのページに戻す。フォーカスは設定の面に残す。
 * 季節と時間帯の変更は受けない。head の inline script がページを読み込み直して当てる。
 */
function follow(garden: Garden, cards: readonly HTMLElement[]): void {
  garden.pause(root.dataset["motion"] === "off");
  root.addEventListener(
    SETTINGS_CHANGE,
    (e) => {
      const change = e.detail;
      if (!("on" in change)) return;
      if (change.name === "motion") {
        garden.pause(!change.on);
        return;
      }
      if (change.on) return;
      try {
        garden.stop();
      } catch (err) {
        console.error(err);
      } finally {
        leave(cards);
      }
    },
    on,
  );
}

/** 和紙に置くセクションを、和紙を掛ける木の順（STATIONS）に、文書の順でなく id で引く */
function cardsInStationOrder(): HTMLElement[] {
  return STATIONS.map(({ id }) =>
    document.querySelector<HTMLElement>(`[data-garden-card][aria-labelledby="${id}"]`),
  ).filter((el) => el !== null);
}

/**
 * 場面のバンドルの起点。トップの head の inline script が、庭を出すときだけこのバンドルを読み込む。
 * 次のときは、場面を組み立てずに、バンドルの読み込みに失敗したときと同じくふつうのページに戻す。
 * バンドルを読み込む間に表示の設定で庭の表示をオフにしたとき、墨の絵と署名が届かなかったとき（class ink-failed）、庭を描けないとき。
 * 描く途中で例外が出たときも、ページが canvas に覆われたままにならないよう、ふつうのページに戻す。
 * data-season と data-time が無いか、季節と時間帯の値でないときは、警告を出してふつうのページに戻す。
 */
function boot(): void {
  if (!root.classList.contains("stage-on")) return;
  if (root.dataset["garden"] === "off") {
    leave([]);
    return;
  }
  const stage = document.querySelector<HTMLElement>("[data-garden-stage]");
  const cards = cardsInStationOrder();
  const intro = root.classList.contains("intro");
  if (intro && root.classList.contains("ink-failed")) {
    leave(cards);
    return;
  }
  const season = root.dataset["season"];
  const time = root.dataset["time"];
  if (!isSeason(season) || !isTimeOfDay(time)) {
    console.warn("data-season か data-time の値が、季節と時間帯でない", { season, time });
    leave(cards);
    return;
  }
  const opts = { season, time, intro };
  let garden: Garden | null = null;
  try {
    if (cards.length !== STATIONS.length) console.warn("和紙に置くセクションが足りない");
    else if (stage !== null) garden = startGarden(stage, opts, cards, () => leave(cards));
  } catch (e) {
    console.error(e);
  }
  if (!garden) {
    leave(cards);
    return;
  }
  root.classList.add("scene-ready");
  performance.mark("garden-scene-ready");
  follow(garden, cards);
  if (intro)
    runIntro(garden, cards, {
      root,
      signal: wiring.signal,
      reveal: () => reveal(garden, cards),
      leave: () => leave(cards),
    });
  else reveal(garden, cards);
}

/** ページの load の後に `start` を呼ぶ。場面は紙と墨の色をスタイルシートのトークンから読み、バンドルはスタイルシートより先に動くことがある */
function afterLoad(start: () => void): void {
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
}

afterLoad(boot);
