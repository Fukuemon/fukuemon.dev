import type { Page } from "@playwright/test";

function installProbe(): void {
  const empty = () => ({ calls: 0, pixels: 0, sumX: 0, sumY: 0 });
  window.__draws = { on: false, all: 0, koi: empty(), pond: empty(), sand: empty() };
  const proto = WebGL2RenderingContext.prototype;
  const draw = proto.drawElements;
  const kindOf = (gl: WebGL2RenderingContext) => {
    const program: unknown = gl.getParameter(gl.CURRENT_PROGRAM);
    if (!(program instanceof WebGLProgram)) return null;
    const has = (name: string) => gl.getUniformLocation(program, name) !== null;
    if (has("uW") && has("uS")) return "koi";
    const sand = gl.getUniformLocation(program, "uSand");
    if (!has("uAge") || !sand) return null;
    return Number(gl.getUniform(program, sand)) > 0.5 ? "sand" : "pond";
  };
  const read = (gl: WebGL2RenderingContext) => {
    const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return new Uint32Array(data.buffer);
  };
  proto.drawElements = function drawElements(...args) {
    const record = window.__draws;
    if (!record.on) return draw.apply(this, args);
    record.all++;
    const kind = kindOf(this);
    if (!kind) return draw.apply(this, args);
    const before = read(this);
    draw.apply(this, args);
    const after = read(this);
    const tally = record[kind];
    tally.calls++;
    for (let i = 0; i < after.length; i++) {
      if (after[i] === before[i]) continue;
      tally.pixels++;
      tally.sumX += i % this.drawingBufferWidth;
      tally.sumY += Math.floor(i / this.drawingBufferWidth);
    }
  };
}

/**
 * 鯉、波紋、砂の輪の描画を、呼び出しの前後の画素を比べて数えられるようにする。開く前に呼ぶ。
 * 同じコマの中で比べるので、時刻、霞、水面の動きの影響を受けない。描かれなければ呼び出しが 0、透明なら画素が 0 になる。
 * 数えるのは `measureDraws` の間だけである。
 */
export const probeDraws = (page: Page) => page.addInitScript(installProbe);

/** `run` の間の描画を数えて返す。`probeDraws` を呼んで開いたページで使う */
export const measureDraws = async (page: Page, run: () => Promise<unknown>) => {
  await page.evaluate(() => {
    const empty = () => ({ calls: 0, pixels: 0, sumX: 0, sumY: 0 });
    window.__draws = { on: true, all: 0, koi: empty(), pond: empty(), sand: empty() };
  });
  await run();
  return page.evaluate(() => {
    window.__draws.on = false;
    return window.__draws;
  });
};
