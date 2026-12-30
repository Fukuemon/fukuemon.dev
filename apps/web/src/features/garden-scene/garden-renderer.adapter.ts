import { WebGLRenderer } from "three";

/** WebGL2 を使えないときと、renderer を作れないときは null を返す */
export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer | null {
  if (document.createElement("canvas").getContext("webgl2") === null) return null;
  try {
    return new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  } catch (e) {
    console.warn(e);
    return null;
  }
}

/** 場面のテクスチャと絵の GPU のメモリを、ページを閉じるまで残さないよう、コンテキストごと捨てる */
export function releaseRenderer(renderer: WebGLRenderer): void {
  renderer.dispose();
  renderer.forceContextLoss();
}
