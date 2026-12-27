import { SCREENS_PANEL_COLORS } from "./screens-panel-colors.mts";
import { registerScreensPanel } from "./screens-panel/manager.tsx";

registerScreensPanel({ dataUrl: "screens-panel/panel.json", colors: SCREENS_PANEL_COLORS });
