/** 16〜231 番は赤、緑、青の 6 段ずつの組で、232 番からは灰色の階調である。 */
const CUBE_START = 16;
const GRAY_START = 232;
// constraint: 16〜255 番は、xterm.js の既定の表と同じ値にする(出典: @xterm/xterm の src/browser/Types.ts の DEFAULT_ANSI_COLORS)
const LEVELS = ["00", "5f", "87", "af", "d7", "ff"];
const GRAY_BASE = 8;
const GRAY_STEP = 10;
const HEX = 16;
const HEX_DIGITS = 2;
const CHANNELS = 3;
/** 赤と緑の 1 段が進む番号の数。 */
const RED_UNIT = LEVELS.length * LEVELS.length;
const GREEN_UNIT = LEVELS.length;

/** 256 色の表の 16〜255 番の色を、#rrggbb で返す。 */
export function paletteHex(index: number): string {
  if (index >= GRAY_START) {
    const gray = (GRAY_BASE + (index - GRAY_START) * GRAY_STEP)
      .toString(HEX)
      .padStart(HEX_DIGITS, "0");
    return `#${gray.repeat(CHANNELS)}`;
  }
  const offset = index - CUBE_START;
  const level = (unit: number) => LEVELS[Math.floor(offset / unit) % LEVELS.length] ?? "00";
  return `#${level(RED_UNIT)}${level(GREEN_UNIT)}${level(1)}`;
}
