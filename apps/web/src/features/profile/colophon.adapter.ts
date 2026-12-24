import { isSeason, isTimeOfDay } from "../../domain/season";
import { colophonMessage, sealText } from "./colophon.logic";

const syncColophon = (root: HTMLElement): void => {
  const season = root.dataset["season"];
  const time = root.dataset["time"];
  if (!isSeason(season) || !isTimeOfDay(time)) return;

  const seal = document.querySelector<HTMLElement>("[data-colophon-seal]");
  const message = document.querySelector<HTMLElement>("[data-colophon-message]");
  if (seal) seal.textContent = sealText(season, time);
  if (message) message.textContent = colophonMessage(season, time);
};

const observeSealVisibility = (): void => {
  const seal = document.querySelector<HTMLElement>("[data-colophon-seal]");
  if (!seal) return;
  if (typeof IntersectionObserver !== "function") {
    seal.dataset["sealVisible"] = "";
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seal.dataset["sealVisible"] = "";
      observer.disconnect();
    },
    { threshold: 0.2 },
  );
  observer.observe(seal);
};

/**
 * 巻末の 2 文字の印と隣の文に、html の data-season / data-time を反映して変化を追従し、画面内に入ったときに印の動きを始め、「最初に戻る」ボタンを動かす。
 * 季節と時間帯の属性が無い環境（JavaScript 無効など）では印と文を書き換えない。
 */
export function wireColophon(): void {
  const root = document.documentElement;
  syncColophon(root);
  new MutationObserver(() => syncColophon(root)).observe(root, {
    attributes: true,
    attributeFilter: ["data-season", "data-time"],
  });
  observeSealVisibility();

  const topButton = document.querySelector<HTMLButtonElement>("[data-colophon-top]");
  topButton?.addEventListener("click", () => {
    const reduced =
      root.dataset["motion"] === "off" ||
      (root.dataset["motion"] !== "on" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const heading = document.getElementById("profile");
    if (heading) {
      heading.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      heading.focus({ preventScroll: true });
      return;
    }
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  });
}
