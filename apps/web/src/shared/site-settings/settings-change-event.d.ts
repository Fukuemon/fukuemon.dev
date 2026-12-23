import type { SETTINGS_CHANGE, SettingsChange } from "./settings";

declare global {
  interface HTMLElementEventMap {
    [SETTINGS_CHANGE]: CustomEvent<SettingsChange>;
  }
}
