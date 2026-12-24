/**
 * デザインシステムのコンポーネントの誤用と、画面のコードに直に書いた色の値を止める lint の規則。
 * スキル setup-design-system が、利用者のリポジトリにコピーする。依存は無い。options の意味は、規則ごとの meta.schema にある。
 * ESLint の plugin の形で default export し、Oxlint の jsPlugins からも同じファイルを読む。
 */
/** @import { TSESLint, TSESTree } from "@typescript-eslint/utils" */

const SOURCES_SCHEMA = {
  description:
    "コンポーネントの import 元。import の文に書くモジュールの指定と完全に一致するものだけを見る（例: @example/ui）",
  type: "array",
  items: { type: "string", minLength: 1 },
  minItems: 1,
};

const COMPOUNDS_SCHEMA = {
  description:
    "ドット記法のコンポーネントの表。import する名前ごとに、ドットの後ろの名前とコンポーネントの名前を書く（例: { Dialog: { Root: DialogRoot } }）",
  type: "object",
  additionalProperties: { type: "object", additionalProperties: { type: "string" } },
};

/** 値の名前の最後か is の直後にあれば、開閉の状態とみなす語。 */
const OPENING_WORDS = new Set(["open", "opened", "shown", "visible"]);

/**
 * 16 進の色。直前が英数字、&（文字参照）、.（private のフィールド）、#、- なら色にしない。
 * _ はユーティリティのクラスの値の区切り（`0_2px_8px_#000`）なので、前後にあっても色にする。
 */
const HEX_COLOR =
  /(?<![A-Za-z0-9&.#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![A-Za-z0-9-])/g;

/** 色の関数。メソッドの `.color(` は見ない。 */
const COLOR_FUNCTION = /(?<![A-Za-z0-9.-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi;

/** テンプレートの文字列に書いた CSS のコメント。報告の行と列をずらさないように、同じ長さの空白に替えて見ない。 */
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;

/**
 * 必須の options を読む。
 * constraint: options の schema を点検しない lint でも、渡し忘れたまま何も見ずに成功させない
 *
 * @param {TSESLint.RuleContext<string, unknown[]>} context - 規則に渡された context
 * @param {readonly string[]} keys - 必須のキー
 * @returns {Record<string, any>} options
 */
function requiredOptions(context, keys) {
  const [options = {}] = context.options;
  const forgotten = keys.filter((key) => !(key in options)).join("、");
  if (forgotten !== "") throw new Error(`options に ${forgotten} が要る`);
  return options;
}

/**
 * JSX の要素の名前を、宣言した場所。同じ名前の引数や変数が内側にあれば、内側の宣言になる。
 *
 * @param {TSESLint.SourceCode} sourceCode - 規則に渡されたファイル
 * @param {TSESTree.JSXIdentifier} tag - JSX の要素の名前
 * @returns {readonly TSESLint.Scope.Definition[]} 宣言。ファイルの中に無ければ空
 */
function definitionsOf(sourceCode, tag) {
  /** @type {(scope: TSESLint.Scope.Scope | null) => readonly TSESLint.Scope.Definition[]} */
  const search = (scope) =>
    scope === null ? [] : (scope.set.get(tag.name)?.defs ?? search(scope.upper));
  return search(sourceCode.getScope(tag));
}

/**
 * 名前を挙げた import の宣言から、import 元での名前を読む。
 *
 * @param {TSESLint.Scope.Definition} definition - 名前の宣言
 * @param {readonly string[]} sources - 見る import 元
 * @returns {string | null} import 元での名前。sources 以外からの import、型だけの import、import でない宣言は null
 */
function importedNameOf({ type, node: specifier, parent: statement }, sources) {
  if (
    type !== "ImportBinding" ||
    specifier.type !== "ImportSpecifier" ||
    !sources.includes(statement.source.value)
  )
    return null;
  if ([specifier.importKind, statement.importKind].includes("type")) return null;
  return specifier.imported.name ?? specifier.imported.value;
}

/**
 * JSX の要素の名前を、デザインシステムのコンポーネントの名前へ引く関数を作る。
 * `import { Dialog as Modal }` と、compounds にある `<Dialog.Root>` を解決する。
 *
 * @param {TSESLint.SourceCode} sourceCode - 規則に渡されたファイル
 * @param {{ sources: readonly string[], compounds?: Record<string, Record<string, string>> }} options - 規則の options
 * @returns {(name: TSESTree.JSXTagNameExpression) => string | null} コンポーネントの名前を返す関数。デザインシステムのコンポーネントでなければ null を返す
 */
function componentResolver(sourceCode, { sources, compounds = {} }) {
  /** @type {(tag: TSESTree.JSXIdentifier) => string | null} */
  const imported = (tag) =>
    definitionsOf(sourceCode, tag).map((definition) => importedNameOf(definition, sources))[0] ??
    null;
  return (name) => {
    if (name.type === "JSXIdentifier") return imported(name);
    const isDotted = name.type === "JSXMemberExpression" && name.object.type === "JSXIdentifier";
    return (isDotted && compounds[imported(name.object)]?.[name.property.name]) || null;
  };
}

/** 式の値を変えずに包む節。括弧の節は、作る parser と作らない parser がある。 */
const WRAPPERS = new Set([
  "ParenthesizedExpression",
  "TSAsExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
]);

/**
 * 包む節を全て外した、中の式。
 *
 * @param {TSESTree.Node} node - 外す前の式
 * @returns {TSESTree.Node} 中の式
 */
function bare(node) {
  return WRAPPERS.has(node.type) ? bare(node.expression) : node;
}

/**
 * 節の直下の節を、書いた順に返す関数を作る。どのプロパティが子かは、parser が示す visitorKeys で決める。
 *
 * @param {TSESLint.SourceCode} sourceCode - 規則に渡されたファイル
 * @returns {(node: TSESTree.Node) => TSESTree.Node[]} 直下の節を返す関数
 */
function childReader({ visitorKeys }) {
  return (node) => (visitorKeys[node.type] ?? []).flatMap((key) => node[key] ?? []).filter(Boolean);
}

/**
 * ソースに直に書いてあり、実行しなくても決まる値。
 *
 * @param {TSESTree.Node} expression - 調べる式
 * @returns {{ value: unknown } | null} 値。決まらない式は null
 */
function constantOf(expression) {
  const node = bare(expression);
  if (node.type === "Literal") return { value: node.value };
  if (node.type === "TemplateLiteral")
    return node.quasis.length === 1 ? { value: node.quasis[0].value.cooked } : null;
  if (node.type === "Identifier" && node.name === "undefined") return { value: undefined };
  const operand =
    node.type === "UnaryExpression" && node.operator === "-" ? constantOf(node.argument) : null;
  return typeof operand?.value === "number" ? { value: -operand.value } : null;
}

/**
 * 条件の式を、値ごとの判定の組み合わせで表したもの。式の書き方の違い（`!!a`、`a === null`、`null == a`）を除いて比べるために使う。
 * fact は、value の値だけで真偽が決まる判定。near は、判定が切り替わる所の値で、2 つの判定を比べるときに試す。
 *
 * @typedef {{ kind: "fact", value: string, name: string, holds: (sample: any) => boolean, near: unknown[] }} Fact
 * @typedef {Fact | { kind: "every" | "some", parts: Condition[] }} Condition
 */

/** @type {Condition} */
const ALWAYS = { kind: "every", parts: [] };
/** @type {Condition} */
const NEVER = { kind: "some", parts: [] };

/** @type {(condition: Condition) => boolean} */
const isConstant = (condition) => condition.kind !== "fact" && condition.parts.length === 0;

/**
 * 条件をまとめる。中身に、ほかを見なくても結果が決まる定数があれば、その定数にする。
 *
 * @param {"every" | "some"} kind - 全てが要るか、どれかでよいか
 * @param {Condition[]} conditions - まとめる条件
 * @returns {Condition} まとめた条件
 */
function combine(kind, conditions) {
  const parts = conditions.flatMap((condition) =>
    condition.kind === kind ? condition.parts : [condition],
  );
  return parts.find(isConstant) ?? { kind, parts };
}

/**
 * 条件の否定。否定は fact まで降ろし、every と some だけの形を保つ。
 *
 * @param {Condition} condition - 元の条件
 * @returns {Condition} 否定した条件
 */
function negate(condition) {
  if (condition.kind === "fact")
    return { ...condition, holds: (sample) => !condition.holds(sample) };
  return {
    kind: condition.kind === "every" ? "some" : "every",
    parts: condition.parts.map(negate),
  };
}

/** 2 つの判定を比べるときに、必ず試す値。 */
const SAMPLES = [undefined, null, false, true, 0, 1, "", "a", {}];

/**
 * premise が成り立てば、必ず conclusion も成り立つか。
 *
 * @param {Condition} premise - 前提
 * @param {Condition} conclusion - 結論
 * @returns {boolean} 必ず成り立つと分かれば true。分からなければ false
 */
function implies(premise, conclusion) {
  if (premise.kind === "some") return premise.parts.every((part) => implies(part, conclusion));
  if (conclusion.kind === "every") return conclusion.parts.every((part) => implies(premise, part));
  if (premise.kind === "every" && premise.parts.some((part) => implies(part, conclusion)))
    return true;
  if (conclusion.kind === "some") return conclusion.parts.some((part) => implies(premise, part));
  if (premise.kind === "every" || premise.value !== conclusion.value) return false;
  return [...SAMPLES, ...premise.near, ...conclusion.near].every(
    (sample) => !premise.holds(sample) || conclusion.holds(sample),
  );
}

/** @type {Record<string, (left: any, right: any) => boolean>} */
const COMPARISONS = {
  "===": (left, right) => left === right,
  // limit: `==` の型の変換は、null と undefined を同じとみなすことだけを再現する
  "==": (left, right) => (left ?? null) === (right ?? null),
  "<": (left, right) => left < right,
  "<=": (left, right) => left <= right,
  ">": (left, right) => left > right,
  ">=": (left, right) => left >= right,
};

/**
 * 値を指す式の、最後の名前。`props.modal.open` なら open。
 *
 * @param {TSESTree.Node} expression - 値を指す式
 * @returns {string} 名前。無ければ空
 */
function lastNameOf(expression) {
  const node = bare(expression);
  switch (node.type) {
    case "Identifier":
      return node.name;
    case "MemberExpression":
      return node.computed ? "" : node.property.name;
    case "ChainExpression":
      return lastNameOf(node.expression);
    case "CallExpression":
      return lastNameOf(node.callee);
    default:
      return "";
  }
}

/**
 * 式が真になる条件を読む関数を作る。
 *
 * @param {TSESLint.SourceCode} sourceCode - 規則に渡されたファイル
 * @returns {(expression: TSESTree.Node) => Condition} 条件を返す関数
 */
function conditionReader(sourceCode) {
  /** `a?.b` と `a!.b` は、`a.b` と同じ値として扱う。 */
  const textOf = (node) => sourceCode.getText(bare(node)).replaceAll(/\s+|[?!](?=\s*\.)/g, "");
  /** @type {(node: TSESTree.Node, holds: Fact["holds"], near?: unknown[]) => Fact} */
  const factOf = (node, holds, near = []) => ({
    kind: "fact",
    value: textOf(node),
    name: lastNameOf(node),
    holds,
    near,
  });

  /** @type {(node: TSESTree.BinaryExpression) => Condition} */
  const comparisonOf = (node) => {
    const { left, right, operator } = node;
    if (["!==", "!="].includes(operator))
      return negate(comparisonOf({ ...node, operator: operator.replace("!", "=") }));
    const compare = COMPARISONS[operator];
    const [onLeft, onRight] = [constantOf(left), constantOf(right)];
    if (compare === undefined || (onLeft === null) === (onRight === null)) {
      return {
        kind: "fact",
        value: [textOf(left), operator, textOf(right)].join(" "),
        name: "",
        holds: Boolean,
        near: [],
      };
    }
    const { value } = onLeft ?? onRight;
    const near = typeof value === "number" ? [value - 1, value, value + 1] : [value];
    return onLeft === null
      ? factOf(left, (sample) => compare(sample, value), near)
      : factOf(right, (sample) => compare(value, sample), near);
  };

  /** @type {(expression: TSESTree.Node) => Condition} */
  const truthOf = (expression) => {
    const node = bare(expression);
    const constant = constantOf(node);
    if (constant !== null) return constant.value ? ALWAYS : NEVER;
    if (node.type === "UnaryExpression" && node.operator === "!")
      return negate(truthOf(node.argument));
    if (
      node.type === "CallExpression" &&
      node.callee.name === "Boolean" &&
      node.arguments.length === 1
    )
      return truthOf(node.arguments[0]);
    if (node.type === "BinaryExpression") return comparisonOf(node);
    if (node.type === "ConditionalExpression") {
      const test = truthOf(node.test);
      return combine("some", [
        combine("every", [test, truthOf(node.consequent)]),
        combine("every", [negate(test), truthOf(node.alternate)]),
      ]);
    }
    if (node.type !== "LogicalExpression") return factOf(node, Boolean);
    const [left, right] = [truthOf(node.left), truthOf(node.right)];
    if (node.operator === "&&") return combine("every", [left, right]);
    const reachesRight =
      node.operator === "||" ? ALWAYS : factOf(node.left, (sample) => (sample ?? null) === null);
    return combine("some", [left, combine("every", [reachesRight, right])]);
  };
  return truthOf;
}

/**
 * 開閉の状態を表す名前の値が、閉じていることを条件に含むか。
 *
 * @param {Condition} condition - 調べる条件
 * @returns {boolean} 含めば true
 */
function readsClosedByName(condition) {
  if (condition.kind !== "fact") return condition.parts.some(readsClosedByName);
  const words = condition.name
    .split(/[^A-Za-z]+|(?<=[a-z])(?=[A-Z])/)
    .flatMap((word) => word.toLowerCase() || []);
  const isOpening =
    OPENING_WORDS.has(words.at(-1)) || (words[0] === "is" && OPENING_WORDS.has(words[1]));
  return isOpening && condition.holds(false) && !condition.holds(true);
}

/**
 * JSX の子に、何かを書いてあるか。改行と字下げ、コメントは、書いていないとみなす。
 *
 * @param {TSESTree.JSXChild} child - 要素か fragment の子
 * @returns {boolean} 書いてあれば true
 */
function isWritten(child) {
  if (child.type === "JSXExpressionContainer")
    return child.expression.type !== "JSXEmptyExpression";
  return child.type !== "JSXText" || /\S/.test(child.value);
}

/**
 * 返しても、画面に何も出ない値か。
 *
 * @param {TSESTree.Expression | null} value - return に書いた値。書いていなければ null
 * @returns {boolean} 何も出さなければ true
 */
function isBlank(value) {
  if (value === null) return true;
  const node = bare(value);
  if (node.type === "JSXFragment") return !node.children.some(isWritten);
  const constant = constantOf(node);
  return constant !== null && [null, undefined, false].includes(constant.value);
}

/**
 * 条件に合うと、何も描かずに関数を終える if 文か。
 *
 * @param {TSESTree.Statement} statement - 関数の直下の文
 * @returns {boolean} 中身が、何も描かない return だけなら true
 */
function isBlankExit(statement) {
  if (statement.type !== "IfStatement") return false;
  /** @type {(inner: TSESTree.Statement) => TSESTree.Statement[]} */
  const flatten = (inner) =>
    inner.type === "BlockStatement" ? inner.body.flatMap(flatten) : [inner];
  const [first, ...rest] = flatten(statement.consequent);
  return rest.length === 0 && first?.type === "ReturnStatement" && isBlank(first.argument);
}

/**
 * JSX の要素の名前が、HTML の要素か。
 *
 * @param {TSESTree.JSXTagNameExpression} tag - JSX の要素の名前
 * @returns {boolean} HTML の要素なら true。コンポーネントなら false
 */
function isHtmlTag(tag) {
  return tag.type === "JSXIdentifier" && !/^[A-Z]/.test(tag.name);
}

/**
 * 要素を返す return と、その return に届く前に関数を終えうる if 文。間にある fragment と HTML の要素は通り抜ける。
 * return は、関数の直下か、if 文の else の中にあるものだけを見る。
 *
 * @param {TSESTree.JSXElement} element - 調べる要素
 * @returns {{ exits: TSESTree.IfStatement[], isInsideHtml: boolean } | null} 何も描かずに関数を終える if 文と、HTML の要素の中にあるか。条件やコンポーネントの中の要素は null
 */
function returnAround(element) {
  let isInsideHtml = false;
  /** @type {TSESTree.Node} */
  let node = element.parent;
  while (node.type !== "ReturnStatement") {
    // limit: コンポーネントの子は、描かれるとは限らないので追わない
    if (node.type === "JSXElement" && isHtmlTag(node.openingElement.name)) isInsideHtml = true;
    else if (node.type !== "JSXFragment" && !WRAPPERS.has(node.type)) return null;
    node = node.parent;
  }
  /** @type {TSESTree.IfStatement[]} */
  const exits = [];
  /** @type {TSESTree.Node} */
  let statement = node;
  for (;;) {
    /** @type {TSESTree.Node | undefined} */
    const outer = statement.parent;
    if (outer?.type === "BlockStatement") {
      const before = outer.body.findIndex((inner) => inner === statement);
      exits.unshift(...outer.body.slice(0, before).filter(isBlankExit));
      if (/Function/.test(outer.parent.type)) return { exits, isInsideHtml };
    } else if (outer?.type === "IfStatement" && outer.alternate === statement) {
      if (isBlankExit(outer)) exits.unshift(outer);
    } else {
      // limit: if 文の条件に合うときの return と、繰り返しや try の中の return は見ない
      return null;
    }
    statement = outer;
  }
}

/** 値がそのまま描かれる場所を作る節。 */
const RENDER_SITES = new Set([
  "ArrowFunctionExpression",
  "JSXExpressionContainer",
  "ReturnStatement",
]);

/**
 * 要素を描くかを決める && か三項と、どの枝に要素があるか。
 * fragment と HTML の要素の中の要素は、外側の fragment か HTML の要素のある場所で決める。
 *
 * @param {TSESTree.JSXElement} element - 調べる要素
 * @returns {{ owner: TSESTree.ConditionalExpression | TSESTree.LogicalExpression, branch: "consequent" | "alternate" | "right", isInsideHtml: boolean } | null} 描く場所にある && か三項、枝、HTML の要素の中にあるか。ほかの場所の要素は null
 */
function deciderOf(element) {
  let isInsideHtml = false;
  /** @type {TSESTree.Node} */
  let value = element;
  for (;;) {
    /** @type {TSESTree.Node | undefined} */
    const outer = value.parent;
    // limit: コンポーネントの子は、描かれるとは限らないので追わない
    if (outer?.type === "JSXElement" && isHtmlTag(outer.openingElement.name)) isInsideHtml = true;
    else if (outer?.type !== "JSXFragment" && !WRAPPERS.has(outer?.type)) break;
    value = outer;
  }
  const owner = value.parent;
  if (owner?.type !== "ConditionalExpression" && owner?.type !== "LogicalExpression") return null;
  const branch = /** @type {const} */ (["consequent", "alternate", "right"]).find(
    (key) => Reflect.get(owner, key) === value,
  );
  if (branch === undefined || (owner.type === "LogicalExpression" && owner.operator !== "&&"))
    return null;
  /** @type {TSESTree.Node | undefined} */
  let site = owner.parent;
  while (site && String(site.type) === "ParenthesizedExpression") site = site.parent;
  return site && RENDER_SITES.has(site.type) ? { owner, branch, isInsideHtml } : null;
}

/**
 * 要素を囲む、ファイルの直下の関数か変数の宣言。
 *
 * @param {TSESTree.JSXElement} element - 調べる要素
 * @returns {TSESTree.Node | null} 宣言。関数と変数のどちらの中にも無ければ null
 */
function topLevelDeclarationOf(element) {
  const path = [];
  for (let node = element; node.type !== "Program"; node = node.parent) path.unshift(node);
  const [declaration, declarator] = /^Export/.test(path[0].type) ? path.slice(1) : path;
  if (declaration.type === "FunctionDeclaration") return declaration;
  return declaration.type === "VariableDeclaration" && declarator.id.type === "Identifier"
    ? declarator
    : null;
}

/** @type {TSESLint.RuleModule<"conditional" | "earlyReturn">} */
const noConditionalOverlay = {
  meta: {
    type: "problem",
    docs: { description: "overlay のコンポーネントを条件付きで描かず、開閉を props で渡す" },
    messages: {
      conditional:
        "`<{{ name }}>` を置くかどうかを、条件で切り替えている。開閉の処理はコンポーネントの中にある。要素は置いたままにし、条件を `{{ openProp }}` に渡す。",
      earlyReturn:
        "この if 文で関数が終わり、`<{{ name }}>` に `{{ openProp }}` が渡らない。if 文を消し、開閉の状態を `{{ openProp }}` に渡す。",
    },
    schema: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: [
        {
          type: "object",
          properties: {
            sources: SOURCES_SCHEMA,
            compounds: COMPOUNDS_SCHEMA,
            overlays: {
              description:
                "条件付きで描かないコンポーネントの名前。閉じるときの処理を自分で持つもの（例: Dialog、DialogContent）を並べる",
              type: "array",
              items: { type: "string" },
              minItems: 1,
            },
            openProp: {
              description: "開閉を渡す props の名前。既定は open",
              type: "string",
              minLength: 1,
            },
          },
          required: ["sources", "overlays"],
          additionalProperties: false,
        },
      ],
    },
  },
  create(context) {
    const options = requiredOptions(context, ["sources", "overlays"]);
    const { sources, compounds, overlays, openProp = "open" } = options;
    const { sourceCode } = context;
    const resolve = componentResolver(sourceCode, { sources, compounds });
    const truthOf = conditionReader(sourceCode);
    /** @type {TSESTree.JSXElement[]} */
    const elements = [];

    /**
     * overlay の要素ごとの、報告に出す名前を決める。
     *
     * @returns {Map<TSESTree.JSXElement, string>} overlay の要素と名前。ファイルに書いた順に並ぶ
     */
    const nameOverlays = () => {
      const direct = new Map(
        elements.map((element) => [element, resolve(element.openingElement.name)]),
      );
      for (const [element, name] of direct) if (!overlays.includes(name)) direct.delete(element);
      // limit: overlay を中で描くコンポーネントは、同じファイルで宣言したものだけを overlay として扱う。別のファイルの中は追わない
      const hosts = new Set([...direct.keys()].map(topLevelDeclarationOf));
      const isHost = (tag) =>
        tag.type === "JSXIdentifier" &&
        /^[A-Z]/.test(tag.name) &&
        definitionsOf(sourceCode, tag).some(({ node }) => hosts.has(node));
      return new Map(
        elements.flatMap((element) => {
          const tag = element.openingElement.name;
          const name = direct.get(element) ?? (isHost(tag) ? tag.name : null);
          return name === null ? [] : [[element, name]];
        }),
      );
    };

    /**
     * overlay が閉じている条件。
     *
     * @param {TSESTree.JSXElement} overlay - 調べる overlay
     * @returns {Condition | null} 条件。開閉の props に、値で変わる式を渡していなければ null
     */
    const closedConditionOf = (overlay) => {
      const passed = overlay.openingElement.attributes.find(
        (attribute) => attribute.name?.name === openProp,
      )?.value;
      if (passed?.type !== "JSXExpressionContainer") return null;
      const closed = negate(truthOf(passed.expression));
      return isConstant(closed) ? null : closed;
    };

    /**
     * overlay を外す条件が、閉じた状態に当たるか。`open` に渡した式と比べる。
     * `a || b` で外すのは、`a` で外すのと `b` で外すのを並べたものと同じなので、分けて見る。
     *
     * @param {TSESTree.JSXElement} overlay - 調べる overlay
     * @param {Condition} removed - overlay を外す条件
     * @returns {boolean} 閉じた状態なら必ず外れるか、閉じた状態のときだけ外れるなら true
     */
    const removesWhenClosed = (overlay, removed) => {
      const closed = closedConditionOf(overlay);
      const reasons = (removed.kind === "some" ? removed.parts : [removed]).filter(
        (reason) => !isConstant(reason),
      );
      return (
        closed !== null &&
        reasons.some((reason) => implies(reason, closed) || implies(closed, reason))
      );
    };

    /**
     * overlay を閉じるときに、overlay を描かずに関数を終える if 文を集める。
     *
     * @param {TSESTree.JSXElement} overlay - 調べる overlay
     * @returns {TSESTree.Statement[]} overlay を返す return に届く前に関数を終える if 文
     */
    const exitsWhenClosed = (overlay) => {
      const drawing = returnAround(overlay);
      if (drawing === null) return [];
      // limit: 変数に入れた式の中と、関数に渡した引数は見ない
      return drawing.exits.filter((statement) => {
        const test = truthOf(statement.test);
        // limit: 渡した式と合わなければ、値の名前で見分ける。HTML の要素の中では、ページ全体を隠す条件と区別できないので、名前を使わない
        return (
          removesWhenClosed(overlay, test) || (!drawing.isInsideHtml && readsClosedByName(test))
        );
      });
    };

    /**
     * && か三項の枝にある overlay を、条件付きの描画として報告するか。
     * HTML の要素の中では、ページ全体を隠す条件と区別できないので、`open` に渡した式と合う条件だけを報告する。
     *
     * @param {TSESTree.JSXElement} overlay - 調べる overlay
     * @param {NonNullable<ReturnType<typeof deciderOf>>} decider - overlay を描くかを決める && か三項
     * @returns {boolean} 報告するなら true
     */
    const isConditional = (overlay, { owner, branch, isInsideHtml }) => {
      if (!isInsideHtml) return true;
      const test = truthOf(owner.type === "ConditionalExpression" ? owner.test : owner.left);
      return removesWhenClosed(overlay, branch === "alternate" ? test : negate(test));
    };

    return {
      JSXElement(node) {
        elements.push(node);
      },
      "Program:exit"() {
        const overlayNames = nameOverlays();
        const reported = new Set();
        for (const [element, name] of overlayNames) {
          const exits = exitsWhenClosed(element).filter((exit) => !reported.has(exit));
          for (const node of exits) {
            reported.add(node);
            context.report({ node, messageId: "earlyReturn", data: { name, openProp } });
          }
        }
        /**
         * && か三項ごとの、overlay がある枝と、枝で最初に報告する名前。報告しない overlay だけの枝は null。
         * 三項の枝が 2 つとも埋まれば、条件は overlay の種類を決めているので報告しない。
         *
         * @type {Map<TSESTree.Node, Map<string, string | null>>}
         */
        const drawnBy = new Map();
        for (const [element, name] of overlayNames) {
          const decider = deciderOf(element);
          if (decider === null) continue;
          const branches = drawnBy.get(decider.owner) ?? new Map();
          branches.set(
            decider.branch,
            branches.get(decider.branch) ?? (isConditional(element, decider) ? name : null),
          );
          drawnBy.set(decider.owner, branches);
        }
        for (const [node, branches] of drawnBy) {
          const [name] = branches.values();
          if (name && branches.size === 1)
            context.report({ node, messageId: "conditional", data: { name, openProp } });
        }
      },
    };
  },
};

/**
 * リテラルで決まる && と || と ?? と三項を、実行される枝に替えた式。
 *
 * @param {TSESTree.Node} node - 元の式
 * @returns {TSESTree.Node} 実行される枝。どの枝か決まらなければ、括弧などを外した元の式
 */
function executedPart(node) {
  const expression = bare(node);
  const decidedBy = { ConditionalExpression: expression.test, LogicalExpression: expression.left }[
    expression.type
  ];
  const constant = decidedBy ? constantOf(executedPart(decidedBy)) : null;
  if (constant === null) return expression;
  if (expression.type === "ConditionalExpression")
    return executedPart(constant.value ? expression.consequent : expression.alternate);
  const stopsAtLeft = {
    "&&": !constant.value,
    "||": Boolean(constant.value),
    "??": (constant.value ?? null) !== null,
  }[expression.operator];
  return executedPart(stopsAtLeft ? expression.left : expression.right);
}

/**
 * spread で渡す値に、children が入りうるか。
 *
 * @param {TSESTree.Expression} argument - spread に書いた式
 * @returns {boolean} 直に書いたオブジェクトに children が無いと分かれば false
 */
function mayHoldChildren(argument) {
  const object = executedPart(argument);
  if (object.type !== "ObjectExpression") return true;
  return object.properties.some((property) => {
    if (property.type === "SpreadElement") return mayHoldChildren(property.argument);
    return property.computed || (property.key.name ?? property.key.value) === "children";
  });
}

/**
 * 親の要素の中身。子を書かずに属性で渡すときは、最後に書いた children の属性の値か、children が入りうる spread を中身にする。
 *
 * @param {TSESTree.JSXElement} parent - 親の要素
 * @returns {TSESTree.Node[]} 中身の節
 */
function contentOf(parent) {
  if (parent.children.some(isWritten)) return parent.children;
  const passed = parent.openingElement.attributes.findLast((attribute) =>
    attribute.type === "JSXSpreadAttribute"
      ? mayHoldChildren(attribute.argument)
      : attribute.name.name === "children",
  );
  if (passed?.type === "JSXSpreadAttribute") return [passed];
  return passed?.value ? [passed.value] : [];
}

/**
 * JSX の要素の名前が、HTML の要素と確定できるか。isHtmlTag と違い、`_Local` や `表示` を HTML の要素とみなさない。
 *
 * @param {TSESTree.JSXTagNameExpression} tag - JSX の要素の名前
 * @returns {boolean} 英小文字で始まる名前なら true
 */
function isCertainHtmlTag(tag) {
  return tag.type === "JSXIdentifier" && /^[a-z]/.test(tag.name);
}

/** その場に書いた関数。 */
const INLINE_FUNCTIONS = new Set(["ArrowFunctionExpression", "FunctionExpression"]);

/** 第 1 引数の関数の戻り値を並べて返す、配列のメソッド。 */
const LIST_METHODS = new Set(["map", "flatMap"]);

/**
 * 呼び出しの結果が、その場に書いた関数の戻り値だけで決まるときの、その関数。
 *
 * @param {TSESTree.CallExpression} call - 関数の呼び出し
 * @returns {TSESTree.Node | null} その場で呼ぶ関数か、繰り返しの第 1 引数に書いた関数。どちらでもなければ null
 */
function drawingFunctionOf({ callee: target, arguments: passed }) {
  const callee = bare(target);
  const isListed =
    callee.type === "MemberExpression" && LIST_METHODS.has(lastNameOf(callee)) && passed.length > 0;
  const drawing = isListed ? bare(passed[0]) : callee;
  return INLINE_FUNCTIONS.has(drawing.type) ? drawing : null;
}

/** @type {TSESLint.RuleModule<"missing">} */
const requiredParts = {
  meta: {
    type: "problem",
    docs: { description: "組み合わせて使うコンポーネントの親に、必須のコンポーネントを入れる" },
    messages: {
      missing:
        "`<{{ name }}>` に {{ missing }} が無い。デザインシステムの文書の組み立てのとおりに入れる。",
    },
    schema: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: [
        {
          type: "object",
          properties: {
            sources: SOURCES_SCHEMA,
            compounds: COMPOUNDS_SCHEMA,
            parts: {
              description:
                "親のコンポーネントごとに、中に要るコンポーネントの名前を並べる（例: { DialogRoot: [DialogContent] }）",
              type: "object",
              additionalProperties: { type: "array", items: { type: "string" } },
              minProperties: 1,
            },
          },
          required: ["sources", "parts"],
          additionalProperties: false,
        },
      ],
    },
  },
  create(context) {
    const { parts, ...components } = requiredOptions(context, ["sources", "parts"]);
    const resolve = componentResolver(context.sourceCode, components);
    const childrenOf = childReader(context.sourceCode);
    /** 中に何を描くかを、このファイルからは読めない所の印。 */
    const UNSEEN = Symbol("unseen");

    /**
     * 関数の本体にある return の値。中で宣言した関数の return は含めない。
     *
     * @type {(node: TSESTree.Node) => TSESTree.Node[]}
     */
    const returnedIn = (node) => {
      if (node.type === "ReturnStatement") return node.argument ? [node.argument] : [];
      return INLINE_FUNCTIONS.has(node.type) || node.type === "FunctionDeclaration"
        ? []
        : childrenOf(node).flatMap(returnedIn);
    };

    /**
     * 式の値になりうる節。
     *
     * @param {TSESTree.Node} expression - 要素でも fragment でもない、executedPart を通した式
     * @returns {TSESTree.Node[] | null} 値になりうる節。何も描かない式は空。値を読めない式は null
     */
    const outcomesOf = (expression) => {
      if (
        ["JSXEmptyExpression", "JSXText", "TemplateLiteral"].includes(expression.type) ||
        constantOf(expression) !== null
      )
        return [];
      switch (expression.type) {
        case "JSXExpressionContainer":
        case "ChainExpression":
          return [expression.expression];
        case "ConditionalExpression":
          return [expression.consequent, expression.alternate];
        case "LogicalExpression":
          return expression.operator === "&&"
            ? [expression.right]
            : [expression.left, expression.right];
        case "ArrayExpression":
          return expression.elements.filter(Boolean);
        case "ArrowFunctionExpression":
        case "FunctionExpression":
          // limit: ジェネレーターの yield は追えない
          if (expression.generator) return null;
          return expression.body.type === "BlockStatement"
            ? returnedIn(expression.body)
            : [expression.body];
        case "CallExpression": {
          const drawing = drawingFunctionOf(expression);
          return drawing && [drawing];
        }
        default:
          return null;
      }
    };

    /**
     * 節が描くコンポーネントの名前を並べる。属性の値の中は数えない。
     *
     * @param {TSESTree.Node} content - 親の中身の節
     * @param {string} parentName - 親のコンポーネントの名前。中にある同じコンポーネントは別の親なので、その下は数えない
     * @returns {Array<string | symbol>} コンポーネントの名前と、読めない所の印
     */
    const drawnIn = (content, parentName) => {
      const drawnInside = (inner) => inner.flatMap((child) => drawnIn(child, parentName));
      const node = executedPart(content);
      if (node.type === "JSXFragment") return drawnInside(node.children);
      if (node.type === "JSXElement") {
        const tag = node.openingElement.name;
        const name = resolve(tag);
        if (name === parentName) return [];
        // limit: 利用者のコンポーネントの中は追えないので、必須のコンポーネントを描きうるとみなす
        return [name ?? (isCertainHtmlTag(tag) ? [] : UNSEEN), drawnInside(contentOf(node))].flat();
      }
      // limit: 変数、関数の呼び出し、spread の値は追えないので、必須のコンポーネントを描きうるとみなす
      const outcomes = outcomesOf(node);
      return outcomes === null ? [UNSEEN] : drawnInside(outcomes);
    };

    return {
      JSXElement(node) {
        const { openingElement: opening } = node;
        const name = resolve(opening.name);
        if (name === null || !Object.hasOwn(parts, name)) return;
        const drawn = contentOf(node).flatMap((content) => drawnIn(content, name));
        const missing = parts[name]
          .flatMap((part) => (drawn.includes(part) ? [] : `\`${part}\``))
          .join("、");
        if (missing !== "" && !drawn.includes(UNSEEN))
          context.report({ node: opening, messageId: "missing", data: { name, missing } });
      },
    };
  },
};

/**
 * モジュールの指定（`import "./a"` の `"./a"`）か。色を書く場所ではない。
 *
 * @param {TSESTree.Literal} node - 調べる文字列
 * @returns {boolean} モジュールの指定なら true
 */
function isModuleSource(node) {
  return (
    [
      "ImportDeclaration",
      "ExportAllDeclaration",
      "ExportNamedDeclaration",
      "ImportExpression",
    ].includes(node.parent.type) && node.parent.source === node
  );
}

/** @type {TSESLint.RuleModule<"hexColor" | "colorFunction" | "primitiveToken">} */
const noRawValues = {
  meta: {
    type: "problem",
    docs: {
      description:
        "画面とコンポーネントのコードに、色の値とプリミティブトークンの名前を直に書かない",
    },
    messages: {
      hexColor:
        "色の値 `{{ value }}` を直に書かない。セマンティックトークンかテーマ変数の名前に替える。",
      colorFunction:
        "色の関数 `{{ value }}` を直に書かない。セマンティックトークンかテーマ変数の名前に替える。",
      primitiveToken:
        "プリミティブトークン `{{ value }}` を画面のコードから参照しない。セマンティックトークンかテーマ変数の名前に替える。",
    },
    schema: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: [
        {
          type: "object",
          properties: {
            basePrefixes: {
              description:
                "プリミティブトークンの変数の名前の接頭辞（例: --base-）。色の値だけを見るときは空の配列を渡す",
              type: "array",
              items: { type: "string", minLength: 1 },
            },
          },
          required: ["basePrefixes"],
          additionalProperties: false,
        },
      ],
    },
  },
  create(context) {
    const { basePrefixes } = requiredOptions(context, ["basePrefixes"]);
    const escapeRegExp = (text) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    const patterns = [
      ["hexColor", HEX_COLOR],
      ["colorFunction", COLOR_FUNCTION],
      ...basePrefixes.map((prefix) => [
        "primitiveToken",
        new RegExp(`(?<![\\w-])${escapeRegExp(prefix)}[\\w-]+`, "g"),
      ]),
    ];
    const { sourceCode } = context;

    /**
     * 色の値とプリミティブトークンの名前を、ファイルの中の位置で報告する。
     *
     * @param {TSESTree.Node} node - 報告する文字列の節
     * @param {string} text - ソースに書いたとおりの文字列
     * @param {number} start - text の先頭の、ファイルの中の位置
     */
    const check = (node, text, start) => {
      for (const [messageId, pattern] of patterns) {
        for (const match of text.matchAll(pattern)) {
          const at = start + match.index;
          context.report({
            node,
            loc: {
              start: sourceCode.getLocFromIndex(at),
              end: sourceCode.getLocFromIndex(at + match[0].length),
            },
            messageId,
            data: { value: match[0] },
          });
        }
      }
    };

    return {
      Literal(node) {
        if (typeof node.value !== "string" || isModuleSource(node)) return;
        check(node, sourceCode.text.slice(node.range[0], node.range[1]), node.range[0]);
      },
      TemplateElement(node) {
        const { raw } = node.value;
        // constraint: 範囲が区切り（先頭の ` か、${ } の閉じる }）を含むかは parser による。含むなら 1 文字後ろが中身の先頭
        const start =
          node.range[1] - node.range[0] > raw.length ? node.range[0] + 1 : node.range[0];
        const withoutComments = raw.replaceAll(CSS_COMMENT, (comment) =>
          comment.replaceAll(/[^\n]/g, " "),
        );
        check(node, withoutComments, start);
      },
    };
  },
};

export default {
  meta: { name: "design-system" },
  rules: {
    "no-conditional-overlay": noConditionalOverlay,
    "no-raw-values": noRawValues,
    "required-parts": requiredParts,
  },
};
