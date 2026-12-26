/**
 * 層と依存の向きと置き場を止める ESLint の規則。スキル setup-fvsa-lint が、利用者のリポジトリにコピーする。
 * 依存は ESLint と Node.js の標準のモジュールだけにする。options の意味は meta.schema にある
 */
import { statSync } from "node:fs";
import path from "node:path";

/** 層の下のパスがこの数より深いと、スライスの中に下位のディレクトリがある */
const SLICE_FILE_PARTS = 2;
/** 層の下のパスがこの数より深いと、下位のディレクトリの中にさらにディレクトリがある */
const SUB_FILE_PARTS = 3;
/** `[` と `]` だけの文字の集合の長さ */
const EMPTY_CLASS_LENGTH = 2;

const DOCS_URL = "https://github.com/Fukuemon/agent-harness/blob/main/packages/fvsa/DesignDoc.md";

/** 既定の層。上から順に、下の層だけを import できる。機能を並べる組み立ての場所は層に含めず、compositionRoot で渡す */
export const DEFAULT_LAYERS = [
  {
    name: "features",
    dir: "features",
    slices: true,
    allow: ["infrastructure", "domain", "shared"],
  },
  { name: "infrastructure", dir: "infrastructure", allow: ["domain", "shared"] },
  { name: "domain", dir: "domain", allow: ["shared/lib"], forbidPackages: ["react", "react-dom"] },
  { name: "shared", dir: "shared", allow: [] },
];

/** 既定の組み立ての場所。置き場から見たディレクトリかファイル */
export const DEFAULT_COMPOSITION_ROOT = ["app", "main.ts", "main.tsx"];

const toPosix = (filePath) => filePath.split(path.sep).join("/");

const isInside = (child, parent) => child === parent || child.startsWith(`${parent}/`);

/** 置き場の優先。長い置き場を先にし、cwd そのものを表す . は最後にする */
const rootRank = (root) => (root === "." ? 0 : root.length);

/** 置き場の . は cwd そのものなので、cwd の外（.. で始まるパス）だけを外す */
const isInsideRoot = (relPath, root) =>
  root === "." ? relPath !== ".." && !relPath.startsWith("../") : isInside(relPath, root);

/**
 * options を既定の値で埋める。
 * @param {Record<string, unknown> | undefined} raw 規則に渡された options
 * @returns {{ roots: string[], layers: typeof DEFAULT_LAYERS, compositionRoot: string[], aliases: Record<string, string> }} 既定の値で埋めた options
 */
export const normalizeOptions = (raw) => ({
  roots: (raw?.roots ?? ["src"]).map((root) =>
    path.posix.normalize(root.replaceAll("\\", "/")).replace(/\/+$/u, ""),
  ),
  layers: raw?.layers ?? DEFAULT_LAYERS,
  compositionRoot: (raw?.compositionRoot ?? DEFAULT_COMPOSITION_ROOT).map((entry) =>
    path.posix.normalize(entry).replace(/\/+$/u, ""),
  ),
  aliases: raw?.aliases ?? {},
});

/**
 * cwd から見たパスを、置き場、層、機能に分ける。
 * @param {string} relPath cwd から見た POSIX のパス
 * @param {ReturnType<typeof normalizeOptions>} options 既定の値で埋めた options
 * @param {boolean} [isTarget] import の先なら true。機能のディレクトリそのもの（入り口の index を省いた import）も、その機能として扱う
 * @returns {{ root: string, inRoot: string, layer: (typeof DEFAULT_LAYERS)[number] | null, composition: boolean, slice: string | null, sub: string | null, nested: boolean } | null} 置き場の外なら null。sub は機能の下の 1 段目のディレクトリ（子）、nested は機能の下の 2 段目より深い置き場
 */
export const locate = (relPath, options, isTarget = false) => {
  const root = options.roots
    .filter((candidate) => isInsideRoot(relPath, candidate))
    .sort((a, b) => rootRank(b) - rootRank(a))[0];
  if (root === undefined) return null;
  const inRoot = root === "." ? relPath : relPath.slice(root.length + 1);
  const layer = options.layers
    .filter((candidate) => isInside(inRoot, candidate.dir))
    .sort((a, b) => b.dir.length - a.dir.length)[0];
  if (layer === undefined) {
    const composition = options.compositionRoot.some(
      (entry) => isInside(inRoot, entry) || (isTarget && stemOf(entry) === stemOf(inRoot)),
    );
    return { root, inRoot, layer: null, composition, slice: null, sub: null, nested: false };
  }
  const rest = inRoot.slice(layer.dir.length + 1).split("/");
  const slice = layer.slices && rest[0] !== "" && (rest.length > 1 || isTarget) ? rest[0] : null;
  const sub = slice !== null && rest.length > SLICE_FILE_PARTS ? rest[1] : null;
  return {
    root,
    inRoot,
    layer,
    composition: false,
    slice,
    sub,
    nested: slice !== null && rest.length > SUB_FILE_PARTS,
  };
};

/** 別名の後ろが / で終わらないときは、別名そのものか、別名の直後が / の指定子だけに当てる */
const matchesAlias = (specifier, prefix) =>
  prefix.endsWith("/")
    ? specifier.startsWith(prefix)
    : specifier === prefix || specifier.startsWith(`${prefix}/`);

const resolveSpecifier = (specifier, importerAbs, cwd, aliases) => {
  if (specifier.startsWith(".")) return path.resolve(path.dirname(importerAbs), specifier);
  const alias = Object.keys(aliases)
    .filter((prefix) => matchesAlias(specifier, prefix))
    .sort((a, b) => b.length - a.length)[0];
  if (alias === undefined) return null;
  return path.resolve(cwd, aliases[alias], specifier.slice(alias.length).replace(/^\/+/u, ""));
};

const matchesPackage = (specifier, pattern) =>
  pattern.endsWith("/*")
    ? specifier.startsWith(pattern.slice(0, -1))
    : specifier === pattern || specifier.startsWith(`${pattern}/`);

/** 許すパスそのものを指す指定子は、拡張子を足すとファイルがあれば、ディレクトリの外の同じ名前のファイルとして扱う */
const isAllowed = (allow, target, resolved, directory) =>
  allow.some((entry) => {
    const [name, ...sub] = entry.split("/");
    if (name !== target.layer.name) return false;
    if (sub.length === 0) return true;
    const allowed = `${target.layer.dir}/${sub.join("/")}`;
    if (target.inRoot === allowed && !directory) return !isSourceFile(resolved);
    return isInside(target.inRoot, allowed);
  });

const isSourceFile = (resolved) =>
  SOURCE_EXTENSIONS.some((extension) =>
    statSync(`${resolved}${extension}`, { throwIfNoEntry: false })?.isFile(),
  );

/**
 * import の先の、機能の下の 1 段目のディレクトリ（子）を返す。機能の直下の名前は、ファイルとディレクトリを区別できないので、ディスクを見て決める。
 * 拡張子を書いた指定子と、拡張子を足すとファイルがある指定子は、親の直下のファイルとする。同じ名前のディレクトリより、ファイルが先に解決されるためである
 * @param {NonNullable<ReturnType<typeof locate>>} to import の先の位置
 * @param {string} resolved import の先の絶対パス
 * @param {string | null} fromSub import したファイルの子
 * @param {boolean} directory 指定子がディレクトリを指す形なら true。同じ名前のファイルより、ディレクトリの index に解決される
 * @returns {string | null} 子でなければ null
 */
const targetSub = (to, resolved, fromSub, directory) => {
  if (to.sub !== null) return to.sub;
  const rest = to.inRoot.slice(to.layer.dir.length + 1).split("/");
  if (rest.length !== SLICE_FILE_PARTS) return null;
  if (directory) return rest[1];
  const name = stemOf(rest[1]);
  if (name !== rest[1])
    return statSync(resolved, { throwIfNoEntry: false })?.isDirectory() ? name : null;
  if (isSourceFile(resolved)) return null;
  return name === fromSub || statSync(resolved, { throwIfNoEntry: false })?.isDirectory()
    ? name
    : null;
};

/** 指定子がディレクトリを指す形（末尾が /、. か ..）かを返す */
const isDirectorySpecifier = (specifier) => /(?:^|\/)\.{0,2}$/u.test(specifier);

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];

const listOr = (items) =>
  items.length === 0 ? "なし" : items.map((item) => `'${item}'`).join("、");

/**
 * 1 つの import を判定する。
 * @param {{ fromRel: string, fromAbs: string, specifier: string, cwd: string }} input import したファイルと指定子
 * @param {ReturnType<typeof normalizeOptions>} options 既定の値で埋めた options
 * @returns {{ messageId: string, data: Record<string, string> } | null} 違反が無ければ null
 */
export const evaluateImport = ({ fromRel, fromAbs, specifier, cwd }, options) => {
  const from = locate(fromRel, options);
  if (from === null || (from.layer === null && !from.composition)) return null;
  const resolved = resolveSpecifier(specifier, fromAbs, cwd, options.aliases);
  if (resolved === null) {
    if (from.layer === null) return null;
    const banned = (from.layer.forbidPackages ?? []).find((pattern) =>
      matchesPackage(specifier, pattern),
    );
    return banned === undefined
      ? null
      : { messageId: "forbiddenPackage", data: { from: from.layer.name, specifier } };
  }
  const to = locate(toPosix(path.relative(cwd, resolved)), options, true);
  if (to === null) return null;
  if (to.root !== from.root)
    return { messageId: "crossRoot", data: { fromRoot: from.root, toRoot: to.root } };
  if (from.layer === null) return null;
  if (to.composition)
    return { messageId: "importComposition", data: { from: from.layer.name, target: specifier } };
  if (to.layer === null) return null;
  if (to.layer.name === from.layer.name) {
    if (!from.layer.slices || to.slice === null) return null;
    if (to.slice === from.slice) {
      if (from.sub === null || isTestPath(fromRel)) return null;
      const toSub = targetSub(to, resolved, from.sub, isDirectorySpecifier(specifier));
      if (toSub === from.sub) return null;
      return toSub === null
        ? {
            messageId: "childToParent",
            data: { slice: from.slice, sub: from.sub, target: specifier },
          }
        : { messageId: "childToSibling", data: { slice: from.slice, from: from.sub, to: toSub } };
    }
    return {
      messageId: "crossSlice",
      data: {
        from: from.slice ?? "",
        to: to.slice,
        lower: listOr(from.layer.allow),
        composers: listOr(options.compositionRoot),
      },
    };
  }
  if (isAllowed(from.layer.allow, to, resolved, isDirectorySpecifier(specifier))) return null;
  return {
    messageId: "layerDirection",
    data: { from: from.layer.name, to: to.layer.name, allowed: listOr(from.layer.allow) },
  };
};

/**
 * ファイルの置き場を判定する。
 * @param {string} fromRel cwd から見た POSIX のパス
 * @param {ReturnType<typeof normalizeOptions>} options 既定の値で埋めた options
 * @returns {{ messageId: string, data: Record<string, string> } | null} 違反が無ければ null
 */
export const evaluatePlacement = (fromRel, options) => {
  const at = locate(fromRel, options);
  if (at === null || fromRel.endsWith(".d.ts")) return null;
  if (at.layer === null) {
    if (at.composition) return null;
    const layers = listOr(options.layers.map((layer) => layer.dir));
    return {
      messageId: "unplaced",
      data: { path: fromRel, layers, composition: listOr(options.compositionRoot) },
    };
  }
  if (at.layer.slices && at.slice === null)
    return { messageId: "outsideSlice", data: { path: fromRel, dir: at.layer.dir } };
  if (at.nested && !isTestPath(fromRel))
    return {
      messageId: "nestedSlice",
      data: { path: fromRel, dir: `${at.layer.dir}/${at.slice}/${at.sub}` },
    };
  return null;
};

/** 既定の役割。名前の形を付けたファイルだけを見て、形の無いファイルは見ない */
export const DEFAULT_ROLES = [
  {
    name: "logic",
    pattern: "*.logic.ts",
    forbidRoles: ["view", "container", "hook"],
    forbidLayers: ["infrastructure"],
    forbidPackages: ["react", "react-dom"],
  },
  {
    name: "view",
    pattern: "*.view.tsx",
    forbidRoles: ["container", "hook"],
    forbidLayers: ["infrastructure"],
    forbidPackages: [],
  },
  {
    name: "hook",
    pattern: "use[A-Z]*.ts",
    forbidRoles: ["view", "container"],
    forbidLayers: [],
    forbidPackages: [],
  },
  {
    name: "container",
    pattern: "*.container.tsx",
    forbidRoles: [],
    forbidLayers: [],
    forbidPackages: [],
  },
];

/** 組み立ての場所から機能の中で import を止める既定の役割 */
export const DEFAULT_COMPOSITION_FORBID_ROLES = ["view"];

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;

/** テストのファイル（*.test.*、*.spec.*、__tests__/ の下）なら true。子の向きと段の数の検査から外す */
const isTestPath = (relPath) => TEST_FILE.test(relPath) || relPath.split("/").includes("__tests__");

const stemOf = (name) => name.replace(/\.[cm]?[jt]sx?$/u, "");

const globToRegExp = (glob) =>
  new RegExp(
    `^${glob
      .split(/(\*|\[[^\]]+\])/u)
      .map((part) =>
        part === "*"
          ? ".*"
          : part.startsWith("[") && part.length > EMPTY_CLASS_LENGTH
            ? part
            : part.replace(/[.+?^${}()|[\]\\]/gu, "\\$&"),
      )
      .join("")}$`,
    "u",
  );

/** コードでない拡張子（.css、.json など）を書いた import の先は、その拡張子を形に含む役割だけに当てる */
const roleOf = (filePath, roles) => {
  const name = path.posix.basename(filePath);
  const stem = stemOf(name);
  const otherExtension = stem === name ? path.posix.extname(name) : "";
  return (
    roles.find((role) => {
      const patternStem = stemOf(role.pattern);
      return (
        (otherExtension === "" || patternStem.endsWith(otherExtension)) &&
        globToRegExp(patternStem).test(stem)
      );
    }) ?? null
  );
};

/**
 * role の規則の options を既定の値で埋める。
 * @param {Record<string, unknown> | undefined} raw 規則に渡された options
 * @returns {ReturnType<typeof normalizeOptions> & { roles: typeof DEFAULT_ROLES, compositionForbidRoles: string[], requireRoles: boolean, requireRolesExcept: string[] }} 既定の値で埋めた options
 */
export const normalizeRoleOptions = (raw) => ({
  ...normalizeOptions(raw),
  roles: raw?.roles ?? DEFAULT_ROLES,
  compositionForbidRoles: raw?.compositionForbidRoles ?? DEFAULT_COMPOSITION_FORBID_ROLES,
  requireRoles: raw?.requireRoles ?? false,
  requireRolesExcept: raw?.requireRolesExcept ?? ["index.ts", "index.tsx"],
});

/**
 * 役割の名前の形を付けたファイルの import を判定する。型だけの import は判定しない。
 * @param {{ fromRel: string, fromAbs: string, specifier: string, cwd: string, typeOnly: boolean }} input import したファイルと指定子
 * @param {ReturnType<typeof normalizeRoleOptions>} options 既定の値で埋めた options
 * @returns {{ messageId: string, data: Record<string, string> } | null} 違反が無ければ null
 */
export const evaluateRoleImport = ({ fromRel, fromAbs, specifier, cwd, typeOnly }, options) => {
  const from = locate(fromRel, options);
  if (from === null || typeOnly || TEST_FILE.test(fromRel)) return null;
  const fromRole = roleOf(fromRel, options.roles);
  const resolved = resolveSpecifier(specifier, fromAbs, cwd, options.aliases);
  if (resolved === null) {
    const banned = (fromRole?.forbidPackages ?? []).find((pattern) =>
      matchesPackage(specifier, pattern),
    );
    return banned === undefined
      ? null
      : { messageId: "roleForbiddenPackage", data: { role: fromRole.name, specifier } };
  }
  const to = locate(toPosix(path.relative(cwd, resolved)), options, true);
  const toRole = roleOf(resolved, options.roles);
  if (
    from.composition &&
    toRole !== null &&
    to?.layer?.slices &&
    options.compositionForbidRoles.includes(toRole.name)
  ) {
    return {
      messageId: "compositionForbiddenRole",
      data: { role: toRole.name, target: specifier },
    };
  }
  if (fromRole === null) return null;
  if (toRole !== null && fromRole.forbidRoles.includes(toRole.name)) {
    return {
      messageId: "roleForbiddenRole",
      data: { role: fromRole.name, target: toRole.name, specifier },
    };
  }
  if (to?.layer && fromRole.forbidLayers.includes(to.layer.name)) {
    return {
      messageId: "roleForbiddenLayer",
      data: { role: fromRole.name, layer: to.layer.name, specifier },
    };
  }
  return null;
};

/**
 * requireRoles のとき、機能のファイルが役割の名前の形を持つかを判定する。
 * @param {string} fromRel cwd から見た POSIX のパス
 * @param {ReturnType<typeof normalizeRoleOptions>} options 既定の値で埋めた options
 * @returns {{ messageId: string, data: Record<string, string> } | null} 違反が無ければ null
 */
export const evaluateRequiredRole = (fromRel, options) => {
  if (!options.requireRoles || TEST_FILE.test(fromRel) || fromRel.endsWith(".d.ts")) return null;
  const at = locate(fromRel, options);
  if (at?.layer?.slices !== true) return null;
  const name = path.posix.basename(fromRel);
  if (options.requireRolesExcept.includes(name) || roleOf(fromRel, options.roles) !== null)
    return null;
  return {
    messageId: "missingRole",
    data: { path: fromRel, patterns: listOr(options.roles.map((role) => role.pattern)) },
  };
};

const listUnknownLayers = (places, layers) => {
  const known = layers.map((layer) => layer.name);
  const unknown = places.flatMap(({ where, names }) =>
    names
      .filter((name) => !known.includes(name))
      .map((name) => `${where} に、layers に無い層の名前 '${name}'`),
  );
  return unknown.length === 0
    ? null
    : { messageId: "unknownLayer", data: { unknown: unknown.join("、"), known: listOr(known) } };
};

/**
 * layers の allow に、layers に無い層の名前があるかを判定する。
 * @param {ReturnType<typeof normalizeOptions>} options 既定の値で埋めた options
 * @returns {{ messageId: string, data: Record<string, string> } | null} 誤りが無ければ null
 */
export const evaluateLayerOptions = ({ layers }) =>
  listUnknownLayers(
    layers.map((layer) => ({
      where: `層 '${layer.name}' の allow`,
      names: layer.allow.map((entry) => entry.split("/")[0]),
    })),
    layers,
  );

/**
 * roles の forbidLayers に、layers に無い層の名前があるかを判定する。既定の roles も判定するので、layers だけで層の名前を変えると誤りになる。
 * @param {ReturnType<typeof normalizeRoleOptions>} options 既定の値で埋めた options
 * @returns {{ messageId: string, data: Record<string, string> } | null} 誤りが無ければ null
 */
export const evaluateRoleOptions = ({ roles, layers }) =>
  listUnknownLayers(
    roles.map((role) => ({
      where: `役割 '${role.name}' の forbidLayers`,
      names: role.forbidLayers,
    })),
    layers,
  );

const UNKNOWN_LAYER_MESSAGE =
  "規則の設定が誤っている。{{unknown}} がある。layers にある名前は {{known}}。";

const importSource = (node) => {
  const literal =
    node.type === "TSImportType"
      ? (node.argument?.literal ?? node.source)
      : node.type === "TSImportEqualsDeclaration"
        ? node.moduleReference?.type === "TSExternalModuleReference"
          ? node.moduleReference.expression
          : null
        : node.source;
  return literal?.type === "Literal" && typeof literal.value === "string" ? literal.value : null;
};

const layerSchema = {
  type: "object",
  properties: {
    name: { type: "string", description: "層の名前。allow とメッセージで使う" },
    dir: { type: "string", description: "置き場から見た層のディレクトリ。例: features、shared/ui" },
    slices: {
      type: "boolean",
      description: "true なら、直下のディレクトリを機能として扱い、機能どうしの import を止める",
    },
    allow: {
      type: "array",
      items: { type: "string" },
      description:
        "import してよいほかの層の名前。層の中の一部だけを許すときは <層の名前>/<サブディレクトリ> と書く。layers に無い名前は誤りにする",
    },
    forbidPackages: {
      type: "array",
      items: { type: "string" },
      description: "この層で import を止めるパッケージ。末尾の /* は、そのスコープの全部に当たる",
    },
  },
  required: ["name", "dir", "allow"],
  additionalProperties: false,
};

/** @type {import('eslint').Rule.RuleModule} */
export const rule = {
  meta: {
    type: "problem",
    docs: { description: "層と依存の向きと置き場を止める", url: DOCS_URL },
    schema: [
      {
        type: "object",
        properties: {
          roots: {
            type: "array",
            items: { type: "string" },
            description:
              "ESLint の cwd から見た、層を置くディレクトリ。アプリごとに 1 つ。cwd の直下に層を置くときは . を渡す。既定は src",
          },
          layers: {
            type: "array",
            items: layerSchema,
            description: "層の一覧。既定は features、infrastructure、domain、shared",
          },
          compositionRoot: {
            type: "array",
            items: { type: "string" },
            description:
              "組み立ての場所。置き場から見たディレクトリかファイル。層を import してよく、どの層からも import されない。既定は app、main.ts、main.tsx",
          },
          aliases: {
            type: "object",
            additionalProperties: { type: "string" },
            description: 'import の別名と、ESLint の cwd から見た指す先。例: { "@/": "src/" }',
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unknownLayer: UNKNOWN_LAYER_MESSAGE,
      crossSlice:
        "機能 '{{from}}' から機能 '{{to}}' を import している。両方が使うものは下の層（{{lower}}）へ移し、機能の組み合わせは組み立ての場所（{{composers}}）で行う。",
      layerDirection:
        "層 '{{from}}' から層 '{{to}}' は import できない。'{{from}}' が import できる層は {{allowed}}。",
      forbiddenPackage:
        "層 '{{from}}' では '{{specifier}}' を import できない。フレームワークと I/O は呼び出す側の層に置き、値を引数で受け取る。",
      crossRoot:
        "置き場 '{{fromRoot}}' から別の置き場 '{{toRoot}}' のファイルを import している。共有するものはワークスペースのパッケージにする。",
      unplaced:
        "'{{path}}' は、層にも組み立ての場所にも入っていない。層のディレクトリ（{{layers}}）か組み立ての場所（{{composition}}）に置く。",
      importComposition:
        "層 '{{from}}' から組み立ての場所（'{{target}}'）は import できない。組み立ての場所は層を import する側で、層からは import しない。",
      outsideSlice:
        "'{{path}}' は、機能のディレクトリに入っていない。'{{dir}}/<機能>/' の下に置く。",
      childToParent:
        "機能 '{{slice}}' の下の '{{sub}}' から、親の機能の直下（'{{target}}'）を import している。参照の向きは親から子だけにし、子が使う値は親から引数で受け取る。",
      childToSibling:
        "機能 '{{slice}}' の下の '{{from}}' から、兄弟の '{{to}}' を import している。子どうしは参照せず、両方を使う処理は親の機能に置く。",
      nestedSlice:
        "'{{path}}' は、機能の下の 2 段目に置かれている。機能の下は 1 段までにし、'{{dir}}/' の直下に置くか、兄弟の機能に分ける。",
    },
  },
  create(context) {
    const options = normalizeOptions(context.options[0]);
    const invalid = evaluateLayerOptions(options);
    if (invalid !== null)
      return {
        Program: (node) => context.report({ node, loc: { line: 1, column: 0 }, ...invalid }),
      };
    const cwd = context.cwd;
    const fromAbs = context.filename;
    const fromRel = toPosix(path.relative(cwd, fromAbs));
    const check = (node) => {
      const specifier = importSource(node);
      if (specifier === null) return;
      const violation = evaluateImport({ fromRel, fromAbs, specifier, cwd }, options);
      if (violation !== null) context.report({ node, ...violation });
    };
    return {
      Program(node) {
        const violation = evaluatePlacement(fromRel, options);
        if (violation !== null) context.report({ node, loc: { line: 1, column: 0 }, ...violation });
      },
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
      TSImportType: check,
      TSImportEqualsDeclaration: check,
    };
  },
};

const sharedSchemaProperties = rule.meta.schema[0].properties;

/** @type {import('eslint').Rule.RuleModule} */
export const roleRule = {
  meta: {
    type: "problem",
    docs: { description: "役割の名前の形を付けたファイルの import を止める", url: DOCS_URL },
    schema: [
      {
        type: "object",
        properties: {
          ...sharedSchemaProperties,
          roles: {
            type: "array",
            description: "役割の一覧。既定は logic、view、hook、container",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "役割の名前" },
                pattern: {
                  type: "string",
                  description:
                    "ファイルの名前の形。* は任意の文字列、[A-Z] のような角括弧は 1 文字の範囲。拡張子は区別しない",
                },
                forbidRoles: {
                  type: "array",
                  items: { type: "string" },
                  description: "import を止める役割",
                },
                forbidLayers: {
                  type: "array",
                  items: { type: "string" },
                  description: "import を止める層の名前。layers に無い名前は誤りにする",
                },
                forbidPackages: {
                  type: "array",
                  items: { type: "string" },
                  description: "import を止めるパッケージ。末尾の /* はスコープの全部に当たる",
                },
              },
              required: ["name", "pattern", "forbidRoles", "forbidLayers", "forbidPackages"],
              additionalProperties: false,
            },
          },
          compositionForbidRoles: {
            type: "array",
            items: { type: "string" },
            description: "組み立ての場所から、機能の中で import を止める役割。既定は view",
          },
          requireRoles: {
            type: "boolean",
            description: "true なら、機能のファイルの全部に役割の名前の形を求める。既定は false",
          },
          requireRolesExcept: {
            type: "array",
            items: { type: "string" },
            description:
              "requireRoles のときに形を求めないファイルの名前。既定は index.ts、index.tsx",
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unknownLayer: UNKNOWN_LAYER_MESSAGE,
      roleForbiddenRole:
        "役割 '{{role}}' のファイルから役割 '{{target}}' のファイル（'{{specifier}}'）は import できない。値は引数か props で受け取る。",
      roleForbiddenLayer:
        "役割 '{{role}}' のファイルから層 '{{layer}}'（'{{specifier}}'）は import できない。データの取得は呼び出す側に置き、値を引数か props で受け取る。",
      roleForbiddenPackage:
        "役割 '{{role}}' のファイルでは '{{specifier}}' を import できない。状態と副作用は別の役割のファイルに分ける。",
      compositionForbiddenRole:
        "組み立ての場所から機能の役割 '{{role}}' のファイル（'{{target}}'）を直接 import している。機能の入り口のファイルを import する。",
      missingRole:
        "'{{path}}' に役割の名前の形が無い。ファイルの名前を {{patterns}} のどれかの形にする。",
    },
  },
  create(context) {
    const options = normalizeRoleOptions(context.options[0]);
    const invalid = evaluateRoleOptions(options);
    if (invalid !== null)
      return {
        Program: (node) => context.report({ node, loc: { line: 1, column: 0 }, ...invalid }),
      };
    const cwd = context.cwd;
    const fromAbs = context.filename;
    const fromRel = toPosix(path.relative(cwd, fromAbs));
    const check = (node) => {
      const specifier = importSource(node);
      if (specifier === null) return;
      const specifiers = node.specifiers ?? [];
      const typeOnly =
        node.type === "TSImportType" ||
        node.importKind === "type" ||
        node.exportKind === "type" ||
        (specifiers.length > 0 &&
          specifiers.every((s) => s.importKind === "type" || s.exportKind === "type"));
      const violation = evaluateRoleImport({ fromRel, fromAbs, specifier, cwd, typeOnly }, options);
      if (violation !== null) context.report({ node, ...violation });
    };
    return {
      Program(node) {
        const violation = evaluateRequiredRole(fromRel, options);
        if (violation !== null) context.report({ node, loc: { line: 1, column: 0 }, ...violation });
      },
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
      TSImportType: check,
      TSImportEqualsDeclaration: check,
    };
  },
};
