// 場面のバンドルで最初に動くファイル。トップの head の inline script が、庭を出すときだけ読み込む。
// 庭を描けないときは、バンドルの読み込みに失敗したときと同じく、ふつうのページに戻す。
// 描く途中で例外が出たときも、ページが canvas に覆われたままにならないよう、ふつうのページに戻す。
import { startGarden, type Garden } from "./garden";
import { runIntro } from "./garden-intro";
import { wireNav } from "./garden-nav";
import { STATIONS } from "../../domain/layout";
import { SETTINGS_CHANGE, type SettingsChange } from "../../shared/site-settings/settings";
import type { Season, TimeOfDay } from "../../domain/season";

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
 */
function follow(garden: Garden, cards: readonly HTMLElement[]): void {
  garden.pause(root.dataset.motion === "off");
  root.addEventListener(
    SETTINGS_CHANGE,
    (e) => {
      const change = (e as CustomEvent<SettingsChange>).detail;
      // 季節と時間帯の変更は、head の inline script が読み込み直して当てる。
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

function boot(): void {
  if (!root.classList.contains("stage-on")) return;
  // バンドルを読み込む間に、表示の設定で庭の表示をオフにしていたら、庭を立ち上げずにふつうのページに戻す。
  if (root.dataset.garden === "off") {
    leave([]);
    return;
  }
  const stage = document.querySelector<HTMLElement>("[data-garden-stage]");
  // 和紙を掛ける木は STATIONS の順なので、セクションを文書の順でなく id で引く。
  const cards = STATIONS.map(({ id }) =>
    document.querySelector<HTMLElement>(`[data-garden-card][aria-labelledby="${id}"]`),
  ).filter((el) => el !== null);
  // data-season と data-time は、head の inline script が、決めた値のどれかを必ず書いている。選んだ値は、表示の設定の applySettings が決めた値に絞っている。
  const intro = root.classList.contains("intro");
  // 墨の絵と署名が届かなかったときは、場面を組み立てずに、ふつうのページに戻す。
  if (intro && root.classList.contains("ink-failed")) {
    leave(cards);
    return;
  }
  const opts = {
    season: root.dataset.season as Season,
    time: root.dataset.time as TimeOfDay,
    intro,
  };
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

// 紙と墨の色は、スタイルシートのトークンから読む。バンドルはスタイルシートより先に動くことがあるので、load を待つ。
if (document.readyState === "complete") boot();
else addEventListener("load", boot, { once: true });
