import type { CodeThemeName } from "@fukuemon/ui";

const DARK = "(prefers-color-scheme: dark)";

/** OS の設定の、ライトとダーク。useSyncExternalStore で読む。 */
export const colorScheme = {
  subscribe: (onChange: () => void) => {
    const query = globalThis.matchMedia?.(DARK);
    query?.addEventListener("change", onChange);
    return () => query?.removeEventListener("change", onChange);
  },
  getSnapshot: (): CodeThemeName => (globalThis.matchMedia?.(DARK).matches ? "dark" : "light"),
};
