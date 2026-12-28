import { useSyncExternalStore } from "react";
import {
  readThemeChoice,
  THEME_CHANGE,
  type ThemeChoice,
  withThemeParam,
} from "@fukuemon/ui/color-theme";

const subscribe = (onChange: () => void) => {
  const root = document.documentElement;
  root.addEventListener(THEME_CHANGE, onChange);
  return () => root.removeEventListener(THEME_CHANGE, onChange);
};

const current = () => readThemeChoice(document.documentElement);

/** `html` に書いた、選んだ明るさを返す。まだ選んでいないときは `undefined` を返し、値が替わると描き直す。 */
export function useThemeChoice(): ThemeChoice | undefined {
  return useSyncExternalStore(subscribe, current, () => undefined);
}

/** fukuemon.dev へのリンクの行き先に、選んだ明るさを URL の `theme` で付ける。まだ選んでいないときは `url` のまま返す。 */
export function useThemedUrl(url: string): string {
  return withThemeParam(url, useThemeChoice());
}
