/** 256 色の表で、テーマの色の次の番号。 */
const CUBE_START = 16;
const GRAY_START = 232;
// constraint: 16〜255 番は、xterm.js の既定の表と同じ値にする(出典: @xterm/xterm の src/browser/Types.ts の DEFAULT_ANSI_COLORS)
const LEVELS = [0, 95, 135, 175, 215, 255];
const GRAY_BASE = 8;
const GRAY_STEP = 10;

const hex = (channel: number) => channel.toString(16).padStart(2, "0");

/** 256 色の表の 16〜255 番の色を、#rrggbb で返す。 */
export function paletteHex(index: number): string {
  if (index >= GRAY_START) {
    const gray = hex(GRAY_BASE + (index - GRAY_START) * GRAY_STEP);
    return `#${gray}${gray}${gray}`;
  }
  const offset = index - CUBE_START;
  return `#${[36, 6, 1]
    .map((unit) => hex(LEVELS[Math.floor(offset / unit) % LEVELS.length] ?? 0))
    .join("")}`;
}
