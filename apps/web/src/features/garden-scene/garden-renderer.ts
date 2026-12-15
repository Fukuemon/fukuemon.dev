// 庭を描く WebGL2 の renderer と、和紙の文を描く CSS3DRenderer を作り、使い終えたら捨てる。
import { PCFSoftShadowMap, WebGLRenderer } from "three";
import { CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";
import { pixelRatio } from "./garden-camera";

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

/**
 * 画素の倍率と影を決める。縦長の画面は影を描かない。
 * 光と影を落とす物は和紙を掛け直すまで動かないので、影は自動で描き直さない。
 */
export function setUpRenderer(renderer: WebGLRenderer, portrait: boolean): void {
  renderer.setPixelRatio(pixelRatio(devicePixelRatio, portrait));
  renderer.shadowMap.enabled = !portrait;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
}

/** 和紙の文を描く CSS3DRenderer の要素を、`stage` の中に置く */
export function mountCssRenderer(stage: HTMLElement, cssRenderer: CSS3DRenderer): void {
  cssRenderer.domElement.classList.add("garden-cards");
  stage.appendChild(cssRenderer.domElement);
}

/** 場面のテクスチャと絵の GPU のメモリを、ページを閉じるまで残さないよう、コンテキストごと捨てる */
export function releaseRenderer(renderer: WebGLRenderer): void {
  renderer.dispose();
  renderer.forceContextLoss();
}

/** 和紙に置く前に、セクションがあった場所 */
export interface CardHome {
  readonly parent: ParentNode | null;
  readonly next: ChildNode | null;
}

/** セクションを、和紙に置く前にあった場所へ戻し、CSS3DRenderer が書いた属性を消す */
export function restoreCards(cards: readonly HTMLElement[], homes: readonly CardHome[]): void {
  // 後ろのセクションから戻す。次の兄弟が、まだ戻していないセクションを指さないようにするためである。
  for (let i = cards.length - 1; i >= 0; i--) {
    const el = cards[i]!;
    el.removeAttribute("style");
    el.removeAttribute("draggable");
    homes[i]!.parent?.insertBefore(el, homes[i]!.next);
  }
}
