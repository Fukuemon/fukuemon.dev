import { closeOnOutsideClick, openModalFrom } from "../../shared/zoom-dialog/zoom-dialog.adapter";

/** 本文の中で、大きく見られる図と画像。 */
const FIGURES = "img, svg.pele, :scope > svg, :scope > p > svg, figure > svg";

/** 押すとほかの動きをする要素と、コードの枠と、実行環境の埋め込みの中は、対象にしない。 */
const EXCLUDED = "a, button, .expressive-code, .playground-code, .playground-embed";

/** 面と、図ごとに複製するひな形。 */
export type ArticleZoomParts = Readonly<{
  dialog: HTMLDialogElement;
  opener: HTMLTemplateElement;
  figureClass: string;
  targetClass: string;
}>;

/** 図の下に置くボタンの前に来る要素。画像だけの段落は段落、Pele の図は横に送る枠ごと包む。 */
function blockOf(figure: Element): Element {
  const scrollBox = figure.closest(".scroll-box");
  if (scrollBox && figure.matches("svg")) return scrollBox;
  const parent = figure.parentElement;
  const alone = parent?.tagName === "P" && parent.childElementCount === 1;
  return alone && parent.textContent?.trim() === "" ? parent : figure;
}

/** 図の中の文字を選んでいるか */
function hasSelectionIn(figure: Element): boolean {
  const selection = getSelection();
  return selection !== null && !selection.isCollapsed && selection.containsNode(figure, true);
}

/** 本文の図と画像に「大きく見る」のボタンを足し、図そのものを押しても同じ面を開くようにする。 */
export function enableArticleZoom(prose: Element, parts: ArticleZoomParts): void {
  const { dialog, opener, figureClass, targetClass } = parts;
  const title = dialog.querySelector("h2");
  const body = dialog.querySelector("[data-zoom-body]");
  if (!title || !body) return;
  closeOnOutsideClick(dialog);
  dialog.addEventListener("close", () => body.replaceChildren());

  let count = 0;
  for (const figure of prose.querySelectorAll<HTMLElement | SVGElement>(FIGURES)) {
    if (figure.closest(EXCLUDED)) continue;
    const button = opener.content.firstElementChild?.cloneNode(true);
    if (!(button instanceof HTMLButtonElement)) return;
    const kind = figure.matches("svg") ? "図" : "画像";
    // constraint: Pele は図の accTitle を、svg の直下の title 要素に出す
    const name =
      figure.getAttribute("alt")?.trim() ||
      figure.querySelector(":scope > title")?.textContent?.trim();
    button.setAttribute("aria-label", name ? `${name} を大きく見る` : `${kind}を大きく見る`);
    button.dataset["testid"] = `article-detail-zoom-open-${count++}`;

    const open = () => {
      title.textContent = kind;
      body.setAttribute("aria-label", name || kind);
      body.replaceChildren(figure.cloneNode(true));
      const copy = body.firstElementChild;
      copy?.classList.remove(targetClass);
      openModalFrom(button, dialog);
      body.scrollLeft = 0;
    };

    const block = blockOf(figure);
    const wrapper = document.createElement(
      block.closest("p") && block.tagName !== "P" ? "span" : "div",
    );
    wrapper.className = figureClass;
    block.before(wrapper);
    wrapper.append(block, button);
    figure.classList.add(targetClass);
    button.addEventListener("click", open);
    figure.addEventListener("click", (event) => {
      // constraint: Pele の図の中のリンクは、リンクの動きを変えない
      if (event.target instanceof Element && event.target.closest("a")) return;
      // constraint: 図の中の文字をドラッグで選んで離したときも、click が届く
      if (hasSelectionIn(figure)) return;
      open();
    });
  }
}
