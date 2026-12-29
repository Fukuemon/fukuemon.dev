import type { Element, ElementContent, Root, RootContent } from "hast";
import {
  type PlaygroundProject,
  type PlaygroundTool,
  isEmbedName,
} from "@fukuemon/playground-project";
import { fromHtml } from "hast-util-from-html";
import { PLAYGROUND_LANG } from "./embeds.logic";
import { embedId, embedUrl, projectDir, readProject } from "./project.adapter";
import { replaceFences } from "../../shared/rehype/rehype-fence";
import { PLAYGROUND_ORIGIN } from "../../shared/playground-origin";

const TOOL_NAME: Record<PlaygroundTool, string> = {
  node: "Node の実行環境",
  sql: "SQL のツール",
  go: "Go のツール",
};

/** rehypePlayground が書いた、コードの実行環境を埋め込む要素か */
export const isCodeEmbed = (el: Element) => el.properties["dataPlaygroundEmbed"] !== undefined;

/** COEP: require-corp の記事で、CORP を返さない別の origin から読むと止められる要素 */
const SUBRESOURCE_TAGS = new Set(["img", "iframe", "video", "audio", "source", "embed", "object"]);

type FileLike = {
  path?: string | undefined;
  data: { astro?: { frontmatter?: Record<string, unknown> } };
};

type Options = {
  origin?: string;
  readProject?: (dir: string) => PlaygroundProject;
};

/**
 * `playground` のコードフェンスを、最初に開くファイルの全文と、押すと実行環境の面を開くボタンに置き換える。
 * フェンスの中身は埋め込みの名前で、プロジェクトは記事の Markdown があるディレクトリの `playground/<名前>/` に置く。
 * コードの実行環境を埋め込む記事に、別の origin の画像と埋め込みがあると、ビルドを失敗させる。
 * Expressive Code より前に動かし、素の `<pre><code>` のまま拾う。
 */
export const rehypePlayground =
  (options: Options = {}) =>
  (tree: Root, file: FileLike) =>
    transform(tree, file, options.origin ?? PLAYGROUND_ORIGIN, options.readProject ?? readProject);

function transform(
  tree: Root,
  file: FileLike,
  origin: string,
  read: (dir: string) => PlaygroundProject,
): void {
  const embeds: Embed[] = [];
  replaceFences(tree, PLAYGROUND_LANG, (source) => {
    const embed = resolveEmbed(file, source.trim(), embeds, read);
    embeds.push(embed);
    const src = embedUrl(origin, embed.project, embed.id);
    return codeWithEmbed(embed, embedElement(embed.project.tool, src, embed.name));
  });
  if (embeds.length > 0) assertIsolatable(tree, file.path);
}

type Embed = { name: string; project: PlaygroundProject; id: string };

function resolveEmbed(
  file: FileLike,
  name: string,
  embeds: readonly Embed[],
  read: (dir: string) => PlaygroundProject,
): Embed {
  if (file.path === undefined) throw new Error("記事のパスが分からない");
  const contentId = file.data.astro?.frontmatter?.["contentId"];
  if (typeof contentId !== "string") throw new Error(`${file.path}: contentId が無い`);
  if (!isEmbedName(name)) throw new Error(`${file.path}: 埋め込みの名前の形が違う: ${name}`);
  if (embeds.some((e) => e.name === name)) {
    throw new Error(`${file.path}: 埋め込みの名前が重なっている: ${name}`);
  }
  return { name, project: read(projectDir(file.path, name)), id: embedId(contentId, name) };
}

function embedElement(tool: PlaygroundTool, src: string, name: string): Element {
  const title = TOOL_NAME[tool];
  return {
    type: "element",
    tagName: "div",
    properties: {
      className: ["playground-embed"],
      dataPlaygroundEmbed: "",
      dataPlaygroundTool: tool,
      dataPlaygroundSrc: src,
      dataPlaygroundTitle: title,
      dataTestid: `article-detail-embed-${name}`,
      dataElement: "実行環境の埋め込み枠",
      dataRepeat: "article-detail-embed-{name}",
    },
    children: [
      {
        type: "element",
        tagName: "button",
        properties: {
          type: "button",
          className: ["playground-embed-open"],
          dataTestid: `article-detail-playground-open-${name}`,
          dataElement: "実行環境を開く操作",
          dataKind: "操作",
          dataRepeat: "article-detail-playground-open-{name}",
        },
        children: [{ type: "text", value: "エディタで開く" }],
      },
    ],
  };
}

/** 最初に開くファイルの全文、実行環境を開くボタン、JavaScript が無効なときの案内を、1 つの要素にまとめる */
function codeWithEmbed({ project }: Embed, embed: Element): Element {
  const path = project.open;
  const content = project.files[path];
  if (content === undefined) throw new Error(`最初に開くファイルが無い: ${path}`);
  const extension = /\.([^./]+)$/.exec(path)?.[1] ?? "txt";
  const code: Element = {
    type: "element",
    tagName: "code",
    properties: { className: [`language-${extension}`] },
    children: [{ type: "text", value: content }],
  };
  // constraint: Expressive Code は title が無いと、1 行目のコメントをファイル名として抜き出す
  Object.assign(code, { data: { meta: `title="${path}"` } });
  const notice: Element = {
    type: "element",
    tagName: "p",
    properties: {},
    children: [{ type: "text", value: "コードを書き換えて動かすには、JavaScript が必要です。" }],
  };
  return {
    type: "element",
    tagName: "div",
    properties: { className: ["playground-code"] },
    children: [
      { type: "element", tagName: "pre", properties: {}, children: [code] },
      embed,
      { type: "element", tagName: "noscript", properties: {}, children: [notice] },
    ],
  };
}

function assertIsolatable(tree: Root, path: string | undefined): void {
  const blocked = crossOriginSources(tree);
  if (blocked.length > 0) {
    throw new Error(
      `${path}: コードの実行環境を埋め込む記事に、別の origin の画像と埋め込みを置けない (docs/adr/cross-origin-isolation-scope.md): ${blocked.join(", ")}`,
    );
  }
}

const isCrossOrigin = (url: string) => /^(?:https?:)?\/\//.test(url);

/** `srcset` は、カンマで区切った「URL と幅か倍率」の並び。hast は、文字列か文字列の配列で持つ */
const srcsetUrls = (value: unknown): string[] =>
  (Array.isArray(value) ? value.join(",") : typeof value === "string" ? value : "")
    .split(",")
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? "")
    .filter((url) => url !== "");

function subresourceUrls(el: Element): string[] {
  const { src, data, poster, srcSet } = el.properties;
  return [src, data, poster]
    .filter((v): v is string => typeof v === "string")
    .concat(srcsetUrls(srcSet));
}

/**
 * 別の origin を指す `src`、`srcset`、`data`、`poster` の値。
 * Astro は rehype-raw をユーザーのプラグインの後に動かすので、Markdown に直に書いた HTML（raw）は要素にしてから見る
 */
function crossOriginSources(node: Root | RootContent | ElementContent): string[] {
  if (node.type === "raw") return crossOriginSources(fromHtml(node.value, { fragment: true }));
  if (node.type !== "root" && node.type !== "element") return [];
  const own =
    node.type === "element" && SUBRESOURCE_TAGS.has(node.tagName)
      ? subresourceUrls(node).filter(isCrossOrigin)
      : [];
  return [...own, ...node.children.flatMap(crossOriginSources)];
}
