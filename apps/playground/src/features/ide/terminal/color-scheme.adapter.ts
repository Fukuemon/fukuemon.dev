import type { CodeThemeName } from "@fukuemon/ui";
import { THEME_CHANGE } from "@fukuemon/ui/color-theme";

const DARK = "(prefers-color-scheme: dark)";

/** 画面の配色。`html` の `data-theme` が指すライトかダーク、無ければ OS の設定。useSyncExternalStore で読む。 */
export const colorScheme = {
  subscribe: (onChange: () => void) => {
    const query = globalThis.matchMedia?.(DARK);
    query?.addEventListener("change", onChange);
    const root = globalThis.document?.documentElement;
    root?.addEventListener(THEME_CHANGE, onChange);
    return () => {
      query?.removeEventListener("change", onChange);
      root?.removeEventListener(THEME_CHANGE, onChange);
    };
  },
  getSnapshot: (): CodeThemeName => {
    const chosen = globalThis.document?.documentElement.dataset["theme"];
    if (chosen === "light" || chosen === "dark") return chosen;
    return globalThis.matchMedia?.(DARK).matches ? "dark" : "light";
  },
};
