/** ライトとダークで選べる値と画面の名前。並びはメニューの順である */
export const THEME_CHOICES = [
  { value: "auto", label: "自動" },
  { value: "light", label: "ライト" },
  { value: "dark", label: "ダーク" },
] as const;

/** 選べる値。`auto` は端末の設定に従う */
export type ThemeChoice = (typeof THEME_CHOICES)[number]["value"];

/** 値を書き換えたときに `html` の要素へ送るイベントの名前 */
export const THEME_CHANGE = "fd-theme-change";

type ThemeRoot = Pick<HTMLElement, "dataset">;

/**
 * 値が選べる値なら返し、ほかは `undefined` を返す
 *
 * @param value - 保存した値や URL の値
 * @returns value が選べる値ならその値、ほかは `undefined`
 * @example
 * ```tsx
 * parseThemeChoice("dark"); // "dark"
 * ```
 */
export function parseThemeChoice(value: unknown): ThemeChoice | undefined {
  return THEME_CHOICES.find((choice) => choice.value === value)?.value;
}

/**
 * URL の引数 `theme` か保存した値を、`html` に書く。
 * 選んだ値は `data-theme-setting` に書き、`light` と `dark` のときだけ `data-theme` にも書く。まだ選んでいないときは、どちらの属性も消す。
 * URL の値が選べる値なら、保存した値より先に使い、保存し直す。
 * 保存できない端末では例外を出さず、URL の値が選べる値なら、そのページを開いている間はその値を使う。
 * URL の値を使えないときに、保存した値が読めないか選べる値でなければ、端末の設定に従う。
 * 強制色の間は `data-theme` を書かず、画面の色を端末の設定に任せる。
 *
 * {@link themeScript} が文字列にして `head` に埋め込むので、この関数の外の名前を参照しない。
 *
 * @returns URL の値を保存できたら `true`、保存できなかったら `false`、URL に選べる値が無ければ `undefined`
 *
 * @param root - `html` の要素
 * @param storage - 保存先を返す関数。読み書きで例外を投げてもよい
 * @param search - ページの URL のクエリ
 * @example
 * ```tsx
 * applyTheme(document.documentElement, () => localStorage, location.search);
 * ```
 */
export function applyTheme(
  root: ThemeRoot,
  storage: () => Pick<Storage, "getItem" | "setItem">,
  search: string,
): boolean | undefined {
  const isChoice = (value: string | null): value is ThemeChoice =>
    value === "auto" || value === "light" || value === "dark";
  const fromUrl = new URLSearchParams(search).get("theme");
  let choice: string | null = isChoice(fromUrl) ? fromUrl : null;
  let saved = choice === null ? undefined : false;
  try {
    if (choice === null) choice = storage().getItem("fd-theme");
    else {
      storage().setItem("fd-theme", choice);
      saved = true;
    }
  } catch {
    // constraint: 保存できない端末では例外を出さず、URL の値を開いているページにだけ当てる。
  }
  let forced = false;
  try {
    forced = matchMedia("(forced-colors: active)").matches;
  } catch {
    // constraint: matchMedia の無い環境では、強制色でないとみなす。
  }
  if (isChoice(choice)) root.dataset["themeSetting"] = choice;
  else delete root.dataset["themeSetting"];
  if (!forced && (choice === "light" || choice === "dark")) root.dataset["theme"] = choice;
  else delete root.dataset["theme"];
  return saved;
}

/**
 * URL のクエリから、`theme` を値に依らず全て除く。ほかの引数は文字を変えずに残す。
 *
 * {@link themeScript} が文字列にして `head` に埋め込むので、この関数の外の名前を参照しない。
 *
 * @param search - `?` で始まるクエリか、空の文字
 * @returns `theme` を除いた `?` で始まるクエリ。引数が残らないときは空の文字
 * @example
 * ```tsx
 * withoutThemeParam("?theme=dark&tab=1"); // "?tab=1"
 * ```
 */
export function withoutThemeParam(search: string): string {
  const rest = search
    .slice(1)
    .split("&")
    // constraint: 先頭の & が無いと、URLSearchParams が組の先頭の ? を捨て、?theme という名前を theme と読む。
    .filter((pair) => pair !== "" && !new URLSearchParams(`&${pair}`).has("theme"));
  return rest.length === 0 ? "" : `?${rest.join("&")}`;
}

/**
 * `head` に置く inline script の中身を作る。描く前に {@link applyTheme} を呼ぶ。
 * URL の `theme` は、保存できたら、ほかの引数とハッシュを残し、履歴を増やさずに URL から除く。残すと、値を選び直して読み込み直したときに URL の値へ戻るためである。
 * URL の値を保存できなかったときは URL に残し、読み込み直しても URL の値になるようにする。その後にメニューで選び直した値を保存できたら、その時点で URL から除く。
 * 戻る操作でブラウザがページを復元したときは、ほかのページで選んだ値を当て直し、{@link THEME_CHANGE} を送る。このページの値を保存できていないときは、このページの値を残す。
 * 強制色が始まるときと解けるときは、このページの値から `data-theme` を付け直し、{@link THEME_CHANGE} を送る。
 *
 * @returns `<script>` の中身にする、すぐに実行する JavaScript の文字列
 * @example
 * Astro のページの `head` に置く。
 * ```astro
 * <script is:inline set:html={themeScript()} />
 * ```
 */
export function themeScript(): string {
  return `(function(apply,strip){
var root=document.documentElement;
var storage=function(){return localStorage};
var saved=apply(root,storage,location.search);
var unsaved=saved===false;
var clean=function(){history.replaceState(history.state,"",location.origin+location.pathname+strip(location.search)+location.hash)};
if(saved===true)clean();
var notify=function(){root.dispatchEvent(new CustomEvent("${THEME_CHANGE}"))};
var repaint=function(){apply(root,function(){return{getItem:function(){return root.dataset.themeSetting||null}}},"");notify()};
root.addEventListener("${THEME_CHANGE}",function(event){
if(!event.detail)return;
saved=event.detail.saved;
if(unsaved&&saved){unsaved=false;clean()}
});
if(typeof matchMedia==="function")matchMedia("(forced-colors: active)").addEventListener("change",repaint);
addEventListener("pageshow",function(event){
if(!event.persisted)return;
if(saved===false)return repaint();
try{localStorage.getItem("fd-theme")}catch(error){return repaint()}
apply(root,storage,"");
notify()
})
})(${applyTheme.toString()},${withoutThemeParam.toString()})`;
}

/**
 * `html` に書いた、選んだ値を返す。まだ選んでいないときは `undefined` を返す
 *
 * @param root - `html` の要素
 * @returns `data-theme-setting` が選べる値ならその値、ほかは `undefined`
 * @example
 * ```tsx
 * const choice = readThemeChoice(document.documentElement) ?? "auto";
 * ```
 */
export function readThemeChoice(root: ThemeRoot): ThemeChoice | undefined {
  return parseThemeChoice(root.dataset["themeSetting"]);
}

/**
 * 選んだ値を `html` に書き、保存し、`html` の要素に {@link THEME_CHANGE} を送る。
 * 保存できない端末でも、開いているページには当てる。保存できたかは、イベントの `detail.saved` に載せる。
 * 強制色の間は `data-theme` を書かない。
 *
 * @param root - `html` の要素
 * @param storage - 保存先を返す関数
 * @param choice - 選んだ値
 * @example
 * ```tsx
 * changeTheme(document.documentElement, () => localStorage, "dark");
 * ```
 */
export function changeTheme(
  root: ThemeRoot & Pick<EventTarget, "dispatchEvent">,
  storage: () => Pick<Storage, "setItem">,
  choice: ThemeChoice,
): void {
  applyTheme(root, () => ({ getItem: () => choice, setItem: () => {} }), "");
  let saved = false;
  try {
    storage().setItem("fd-theme", choice);
    saved = true;
  } catch {
    // constraint: 保存できない端末では例外を出さず、開いているページにだけ当てる。
  }
  root.dispatchEvent(new CustomEvent(THEME_CHANGE, { detail: { saved } }));
}

/**
 * URL の引数 `theme` に、選んだ値を付ける。既にある `theme` は置き換え、ほかの引数とハッシュは文字を変えずに残す。
 * まだ選んでいないときは、URL を変えない。
 *
 * @param url - 行き先の URL
 * @param choice - 選んだ値。undefined のときは URL を変えない
 * @returns `theme` を付けた URL。choice が undefined のときは url のまま
 * @example
 * ```tsx
 * withThemeParam("https://play.fukuemon.dev/code/", "dark"); // "https://play.fukuemon.dev/code/?theme=dark"
 * ```
 */
export function withThemeParam(url: string, choice: ThemeChoice | undefined): string {
  if (choice === undefined) return url;
  const hashAt = url.indexOf("#");
  const hash = hashAt === -1 ? "" : url.slice(hashAt);
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const queryAt = beforeHash.indexOf("?");
  const path = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
  const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1);
  const rest = withoutThemeParam(`?${query}`);
  return `${path}${rest === "" ? "?" : `${rest}&`}theme=${choice}${hash}`;
}
