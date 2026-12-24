import {
  isSeason,
  isTimeOfDay,
  seasonOf,
  timeOfDayOf,
  type Season,
  type TimeOfDay,
} from "../../domain/season";
import { SETTINGS_CHANGE } from "../../shared/site-settings/settings";
import { colophonMessage, sealText } from "./colophon.logic";

const renderColophon = (season: Season, time: TimeOfDay): void => {
  const seal = document.querySelector<HTMLElement>("[data-colophon-seal]");
  const message = document.querySelector<HTMLElement>("[data-colophon-message]");
  if (seal) seal.textContent = sealText(season, time);
  if (message) message.textContent = colophonMessage(season, time);
};

const isReducedMotion = (root: HTMLElement): boolean =>
  root.dataset["motion"] === "off" ||
  (root.dataset["motion"] !== "on" && matchMedia("(prefers-reduced-motion: reduce)").matches);

const observeSealVisibility = (root: HTMLElement): (() => void) => {
  const seal = document.querySelector<HTMLElement>("[data-colophon-seal]");
  if (!seal) return () => {};
  if (isReducedMotion(root) || typeof IntersectionObserver !== "function") {
    seal.dataset["sealVisible"] = "";
    return () => {};
  }

  seal.dataset["sealPending"] = "";
  let revealed = false;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      reveal();
    },
    { threshold: 0.2 },
  );
  const reveal = (): void => {
    if (revealed) return;
    revealed = true;
    delete seal.dataset["sealPending"];
    seal.dataset["sealVisible"] = "";
    observer.disconnect();
  };
  observer.observe(seal);
  return reveal;
};

/**
 * 巻末の 2 文字の印と隣の文に季節と時間帯を反映して設定変更に追従し、画面内に入ったときに印の動きを始める。
 * 季節と時間帯の属性が無い環境（JavaScript 無効など）では印と文を書き換えない。
 */
export function wireColophon(): void {
  const root = document.documentElement;
  const initialSeason = root.dataset["season"];
  const initialTime = root.dataset["time"];
  let currentSeason: Season | null = isSeason(initialSeason) ? initialSeason : null;
  let currentTime: TimeOfDay | null = isTimeOfDay(initialTime) ? initialTime : null;
  if (currentSeason && currentTime) renderColophon(currentSeason, currentTime);

  const revealSeal = observeSealVisibility(root);

  root.addEventListener(SETTINGS_CHANGE, (event) => {
    const change = event.detail;
    if (change.name === "motion") {
      if (!change.on) revealSeal();
      return;
    }
    if (change.name === "garden") return;
    const now = new Date();
    const nextSeason: Season =
      change.name === "season"
        ? change.value === "auto"
          ? seasonOf(now)
          : change.value
        : (currentSeason ?? seasonOf(now));
    const nextTime: TimeOfDay =
      change.name === "time"
        ? change.value === "auto"
          ? timeOfDayOf(now)
          : change.value
        : (currentTime ?? timeOfDayOf(now));
    currentSeason = nextSeason;
    currentTime = nextTime;
    renderColophon(nextSeason, nextTime);
  });
}
