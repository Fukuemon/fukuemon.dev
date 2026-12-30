import { clsx } from "clsx";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";

import { EditorRow, TreeRow } from "./TreeRow";
import { ancestorsOf, branchesToOpen, flatten } from "./tree-nodes";
import { useTreeDrag } from "./useTreeDrag";
import styles from "./TreeView.module.css";
import { useTreeKeyboard } from "./useTreeKeyboard";

/** 木の 1 つの項目。children を持つ項目は枝で、開閉できる。 */
export type TreeNode = {
  id: string;
  /** タイプアヘッドで探す文字。content を渡さないときは、画面にもこの文字を描く。 */
  label: string;
  /**
   * label の代わりに描く中身。文字の一部を太字にするときに使う。読み上げる名前は、この中身の文字になる。
   * label と同じ文字を描き、押せる要素を入れない。treeitem の中に、ほかの操作を置けないためである。名前の欄は、TreeViewProps の editor で描く。
   */
  content?: ReactNode | undefined;
  /**
   * 枝の子。TreeView は、見えている項目の children を読み、閉じた枝の子の children は読まない。そのため、子を初めて読まれたときに作る getter で渡してよい。
   * editor を渡したときだけ、欄を置く項目を探すために、木の全体の children を読む。
   */
  children?: readonly TreeNode[] | undefined;
  /** ラベルの左に描く印。枝は、開いているかを受け取る。印は `aria-hidden` にする。 */
  icon?: ((isOpen: boolean) => ReactNode) | undefined;
  /** 名前の後ろ（行の右端）に出す印。読み上げる名前に入る。 */
  mark?: ReactNode | undefined;
  /** 枝を閉じている間だけ、mark の後ろに出す印。子孫の印をまとめて出すときに使う。 */
  closedMark?: ReactNode | undefined;
};

/**
 * 木の行の中に描く名前の欄。content に欄を渡す。
 * rename は、id の項目の名前の代わりに content を描く。
 * insert は、parentId の枝の子の先頭（parentId が undefined のときは木の先頭）に行を 1 つ足し、content を描く。parentId は children を持つ項目の id にする。
 * insert の行の印は icon で渡す。行は開かないので、印は閉じた形を渡す。
 * 欄のある行までの枝は開く。欄を外した後、フォーカスがどこにも無ければ、木の項目へ戻す。
 * 欄を外すまでに selectedId が変わり、その項目が見えていればその項目へ、変わらなければ前にいた項目へ戻す。
 * 欄を開いている間は、行にフォーカスの輪を引かない。content に渡す欄が、自分のフォーカスの表示を持つ。
 */
export type TreeEditor =
  | { kind: "rename"; id: string; content: ReactNode }
  | {
      kind: "insert";
      parentId: string | undefined;
      isBranch: boolean;
      icon?: ReactNode;
      content: ReactNode;
    };

/** TreeView の props。選んだ項目は呼ぶ側が selectedId で持ち、開いている枝は TreeView が持つ。defaultExpandedIds は最初の状態だけを決める。 */
export type TreeViewProps = {
  /** 木の読み上げる名前。 */
  label: string;
  items: readonly TreeNode[];
  /** 選んだ項目。フォーカスの移動では変わらず、Enter のキーかクリックで onSelect を呼ぶ。 */
  selectedId?: string | undefined;
  onSelect?: ((id: string) => void) | undefined;
  defaultExpandedIds?: readonly string[] | undefined;
  /** 渡すと、項目で F2 のキーを押したときに呼ぶ。名前を変える欄を開くための入口で、項目には `aria-keyshortcuts` で示す。 */
  onRequestRename?: ((id: string) => void) | undefined;
  /** 渡すと、項目で Delete のキーを押したときに呼ぶ。削除の確認を開くための入口で、項目には `aria-keyshortcuts` で示す。 */
  onRequestDelete?: ((id: string) => void) | undefined;
  /** compact は、項目の高さを 24px 以上にし、触る端末（pointer: coarse）では 44px にする（apps/playground/adr/dense-text-and-targets.md）。コードを動かす画面の木に使い、文字は textSize で選ぶ。 */
  density?: "default" | "compact" | undefined;
  /**
   * density が compact のときの文字。compact は 12px（コンソールの値の木）、body-compact は 13px（ファイルの木）にする。
   * body-compact では、選んだ項目を太字にせず、面の色と左の 2px の主の色の罫で示す。太字にすると名前の幅が変わり、行の中身の位置がずれるためである。
   */
  textSize?: "compact" | "body-compact" | undefined;
  /** 開いている項目。`aria-current="true"` を付ける。 */
  currentId?: string | undefined;
  /**
   * outline は、字下げを 1 段 16px にして階層の縦線を引き、開いている項目（currentId）を主の色の面と左の罫、選んだ項目を灰色の面にする。
   * ファイルの一覧で使う。
   */
  appearance?: "default" | "outline" | undefined;
  /** 渡すと、木の行の中に名前の欄を描く。欄の中のキーとクリックは、木の操作に使わない。 */
  editor?: TreeEditor | undefined;
  /**
   * 欄を閉じた後に、フォーカスを移す項目の id。欄で作った項目か、名前を変えた項目を渡す。取り消したときは渡さない。
   * editor を外す更新と同じ更新か、それより前に渡す。TreeView は欄を外した後に 1 回だけ読むので、外した後に変えても効かない。
   * 欄を閉じた後、この項目が見えるようになったら、その項目へフォーカスを移す。戻す項目が無いか、戻した項目が木から消えたときも、フォーカスがどこにも無い間は待つ。
   * 呼ぶ側が、後から木に項目を足すことがあるためである。
   * 移る前に木を操作するか、フォーカスがほかの要素へ移ったら、移さない。項目が出ないまま、フォーカスが戻した項目に残る間は待ち続ける。
   */
  focusAfterEdit?: string | undefined;
  /**
   * false にすると、木の項目を Tab のキーの順に入れない。呼ぶ側が、外の要素からフォーカスを木の項目へ移す。
   * 木を、キーボードで移る別の要素（一覧の行）の中に置くときに使う。止まる箇所を外の要素の 1 つにするためである。
   * 呼ぶ側は、`role="tree"` の要素の中の `role="treeitem"` の要素を探して `focus()` を呼んでよい。項目は、見えている順に、平らに DOM に並ぶ。
   */
  isTabStop?: boolean | undefined;
  /**
   * 渡すと、木の端でキーを押したときに呼ぶ。最初の項目での上の矢印、最後の項目での下の矢印、閉じた根の項目での左の矢印である。
   * 呼ぶときは、キーを押した木の項目にフォーカスがある。呼ぶ側は、フォーカスのある要素から、端に着いた木を探してよい。
   * 呼ぶ側は、フォーカスを木の外へ移す。渡さないときは、端のキーで何もしない。
   */
  onEdge?: ((key: "ArrowUp" | "ArrowDown" | "ArrowLeft") => void) | undefined;
  /**
   * 渡すと、マウスで項目をドラッグし、枝の行か木の空いた所へ落とせる。落とした項目の id と、落とす先の枝の id（根は undefined）で呼ぶ。
   * 葉の行へ落としたときは、その葉の親の枝を落とす先にする。落とす先が項目のいまの親でも呼ぶ。断るかは呼ぶ側が決める。
   * ドラッグの間は、落とす先の枝の行を塗り、根へ落とすときは木の全体に内側の輪を引く。閉じた枝の上で DRAG_OPEN_MS の間止まると、その枝を開く。落とした後は、落とす先の枝を開く。
   */
  onDropItem?: ((id: string, targetId: string | undefined) => void) | undefined;
  /**
   * 渡すと、false を返す枝（根は undefined）を、ドラッグ＆ドロップの落とす先にしない。その枝の上では、行を塗らず、開かず、落としても onDropItem を呼ばない。
   */
  canDropOn?: ((targetId: string | undefined) => boolean) | undefined;
  /**
   * 渡すと、その項目が木に出たときに、祖先の枝を開き、フォーカスをその項目へ移す。欄を使わない操作（項目を移す操作）の後に、移した項目へ移るときに使う。
   * 同じ値では 1 度だけ移す。移る前にフォーカスがほかの要素へ移っても、項目が出たら移す。
   */
  revealId?: string | undefined;
  /** revealId の項目へフォーカスを移した後に呼ぶ。呼ぶ側は revealId を undefined に戻す。戻すと、同じ id をもう一度渡したときにも移る。 */
  onRevealed?: ((id: string) => void) | undefined;
};

/**
 * 項目を階層で並べる木。WAI-ARIA APG の Tree View のキーボードの操作に従う。
 * 上下の矢印のキーで見えている項目の間を移り、Home と End で端へ移る。
 * 右の矢印のキーは、閉じた枝を開き、開いた枝では最初の子へ移る。左の矢印のキーは、開いた枝を閉じ、それ以外では親へ移る。
 * Enter のキーは、onSelect を渡すと項目を選び、渡さないと枝を開閉する。onSelect を渡さないときは、Space のキーでも枝を開閉する。
 * 文字を打つと、その文字で始まるラベルの項目へ移る（タイプアヘッド）。続けて打つと、打った文字の並びで探す。同じ文字だけを繰り返すと、その文字で始まる項目を順に巡る。
 * 見えている項目を `aria-level` 付きで平らに並べる。`group` で入れ子にすると、フォーカスの枠が子の項目まで囲むためである。
 *
 * @param props - 木の名前と項目、選択と開閉の扱い、キーとマウスの操作で呼ぶ関数
 * @returns `role="tree"` の `<ul>` 要素。items が空で、足す名前の欄も無いときは、項目を持たない
 * @example
 * ```tsx
 * <TreeView
 *   label="ファイル"
 *   items={[{ id: "src", label: "src", children: [{ id: "src/index.ts", label: "index.ts" }] }]}
 *   selectedId={selectedId}
 *   onSelect={setSelectedId}
 * />
 * ```
 */
export function TreeView({
  label,
  items,
  selectedId,
  onSelect,
  defaultExpandedIds = [],
  onRequestRename,
  onRequestDelete,
  density = "default",
  textSize = "compact",
  currentId,
  appearance = "default",
  editor,
  focusAfterEdit,
  isTabStop = true,
  onEdge,
  onDropItem,
  revealId,
  onRevealed,
  canDropOn,
}: TreeViewProps) {
  const isCompact = density === "compact";
  const isBodyCompact = isCompact && textSize === "body-compact";
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(defaultExpandedIds));
  const [revealed, setRevealed] = useState<string | undefined>(undefined);
  if (revealId === undefined && revealed !== undefined) setRevealed(undefined);
  const toReveal =
    revealId !== undefined && revealed !== revealId ? (ancestorsOf(items, revealId) ?? []) : [];
  const closed = [...branchesToOpen(items, editor), ...toReveal].filter((id) => !expanded.has(id));
  // 欄を出すときに閉じた枝を開く。開いた状態は欄を外した後も残すので、描く間に state を直す
  if (closed.length > 0) setExpanded(new Set([...expanded, ...closed]));
  const visible = flatten(items, expanded);
  // 移した項目が見えるようになったら、フォーカスを移す。同じ値では 1 度だけ移す
  const [revealedFocus, setRevealedFocus] = useState<{ id: string }>();
  if (
    revealId !== undefined &&
    revealed !== revealId &&
    visible.some((v) => v.node.id === revealId)
  ) {
    setRevealed(revealId);
    setRevealedFocus({ id: revealId });
  }
  const [focusedId, setFocusedId] = useState<string | undefined>(undefined);
  const tabStopId = visible.some((v) => v.node.id === focusedId)
    ? focusedId
    : (visible.find((v) => v.node.id === selectedId) ?? visible[0])?.node.id;
  const itemRefs = useRef(new Map<string, HTMLLIElement>());
  const editorRef = useRef<HTMLSpanElement>(null);
  const isMounted = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const focus = (id: string | undefined) => {
    if (id === undefined) return;
    setFocusedId(id);
    itemRefs.current.get(id)?.focus();
  };

  const isEditing = editor !== undefined;
  const follow = useRef<{ from: string | undefined; id: string } | undefined>(undefined);
  const readSelectedId = useEffectEvent(() => selectedId);
  // フォーカスがまだ戻した項目にあり、作った項目か名前を変えた項目が見えるようになったら、その項目へ移る。フォーカスが動いたらやめる
  const followEdited = useEffectEvent(() => {
    const pending = follow.current;
    if (pending === undefined) return;
    const active = document.activeElement;
    // 戻した項目が木から消えたか、戻す項目が無かったときは、フォーカスが body にある間は追い続ける
    const isLost =
      (active === null || active === document.body) &&
      (pending.from === undefined || !itemRefs.current.has(pending.from));
    if (!isLost && (pending.from === undefined || active !== itemRefs.current.get(pending.from))) {
      follow.current = undefined;
      return;
    }
    if (!visible.some((v) => v.node.id === pending.id)) return;
    follow.current = undefined;
    focus(pending.id);
  });

  // 欄を外すまでに選んだ項目が変わったらその項目へ、変わらなければ前にいた項目へ戻す。
  // フォーカスがほかの要素にあるときは、欄の外を押して確定したときなので、動かさない
  const restoreFocus = useEffectEvent((selectedAtStart: string | undefined) => {
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    const isNewSelection =
      selectedId !== selectedAtStart && visible.some((v) => v.node.id === selectedId);
    const target = isNewSelection ? selectedId : tabStopId;
    focus(target);
    // 呼ぶ側が、後から木に項目を足すことがある。その項目が見えるようになったら移る
    if (focusAfterEdit !== undefined && focusAfterEdit !== target) {
      follow.current = { from: target, id: focusAfterEdit };
      followEdited();
    }
  });

  useEffect(() => followEdited());

  const focusRevealed = useEffectEvent((id: string) => {
    focus(id);
    onRevealed?.(id);
  });
  useEffect(() => {
    if (revealedFocus === undefined) return;
    // ダイアログを閉じたときに、ブラウザが開いた要素へフォーカスを戻すので、その後に移す
    const timer = window.setTimeout(() => focusRevealed(revealedFocus.id), 0);
    return () => window.clearTimeout(timer);
  }, [revealedFocus]);

  useEffect(() => {
    if (!isEditing) return;
    follow.current = undefined;
    const selectedAtStart = readSelectedId();
    // blur での確定は、フォーカスが次の要素へ移る前に描き直すので、移り終えた後に見る
    return () => {
      window.setTimeout(() => {
        // 欄を開いたまま木を外したときは、外した後にタイマーが動くので、何もしない
        if (isMounted.current) restoreFocus(selectedAtStart);
      }, 0);
    };
  }, [isEditing]);

  const isFromEditor = (event: { target: EventTarget }) =>
    event.target instanceof Node && editorRef.current?.contains(event.target) === true;

  const setOpen = (id: string, isOpen: boolean) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (isOpen) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const { dropTarget, dragOver, drop, dragStart, dragLeave, endDrag } = useTreeDrag({
    onDropItem,
    canDropOn,
    expanded,
    setOpen,
  });
  const handleKeyDown = useTreeKeyboard({
    visible,
    expanded,
    onSelect,
    onRequestRename,
    onRequestDelete,
    onEdge,
    focus,
    setOpen,
    isFromEditor,
    onKeyActivity: () => {
      follow.current = undefined;
    },
  });

  const shortcutText = [onRequestRename && "F2", onRequestDelete && "Delete"]
    .filter(Boolean)
    .join(" ");
  const shortcuts = shortcutText || undefined;
  const isOutline = appearance === "outline";
  const look = { isCompact, isBodyCompact, isOutline };

  const rows = visible.map(({ node, level, parentId, setSize, posInSet }, index) => {
    const isBranch = node.children !== undefined;
    const isOpen = expanded.has(node.id);
    const dropId = isBranch ? node.id : parentId;
    return (
      <TreeRow
        {...look}
        editorSlotRef={editorRef}
        isClickable={isBranch || onSelect !== undefined}
        isCurrent={currentId !== undefined && node.id === currentId}
        isDraggable={onDropItem !== undefined && !isEditing}
        isDropTarget={isBranch && dropTarget !== undefined && dropTarget.id === node.id}
        isOpen={isOpen}
        isSelected={onSelect ? node.id === selectedId : undefined}
        key={node.id}
        level={level}
        node={node}
        onClick={(event) => {
          if (isFromEditor(event)) return;
          follow.current = undefined;
          setFocusedId(node.id);
          if (isBranch) setOpen(node.id, !isOpen);
          onSelect?.(node.id);
        }}
        onDragEnd={onDropItem && endDrag}
        onDragOver={
          onDropItem && ((event) => dragOver(event, { id: dropId }, isBranch ? node.id : undefined))
        }
        onDragStart={
          onDropItem &&
          ((event) => {
            if (isFromEditor(event)) return;
            dragStart(event, node.id, node.label);
          })
        }
        onDrop={onDropItem && ((event) => drop(event, dropId))}
        onFocus={setFocusedId}
        onKeyDown={(event) => handleKeyDown(event, index)}
        posInSet={posInSet}
        renaming={editor?.kind === "rename" && editor.id === node.id ? editor : undefined}
        rowRef={(element) => {
          if (element) itemRefs.current.set(node.id, element);
          else itemRefs.current.delete(node.id);
        }}
        setSize={setSize}
        shortcuts={shortcuts}
        tabIndex={isTabStop && node.id === tabStopId ? 0 : -1}
      />
    );
  });

  if (editor?.kind === "insert") {
    const parentIndex = visible.findIndex((v) => v.node.id === editor.parentId);
    const parent = visible[parentIndex];
    // 親が木に無いか枝でないときは、足す場所が無いので行を出さない
    if (editor.parentId === undefined || parent?.node.children !== undefined) {
      rows.splice(
        parentIndex + 1,
        0,
        <EditorRow
          {...look}
          content={editor.content}
          editorSlotRef={editorRef}
          icon={editor.icon}
          isBranch={editor.isBranch}
          // 項目の id と重ならない key にする
          key={"\0editor"}
          level={parent ? parent.level + 1 : 1}
        />,
      );
    }
  }

  return (
    <ul
      aria-label={label}
      className={clsx(
        styles["tree"],
        isBodyCompact ? styles["treeBodyCompact"] : isCompact && styles["treeCompact"],
        isOutline && styles["treeOutline"],
        onDropItem && styles["treeGrow"],
        dropTarget !== undefined && dropTarget.id === undefined && styles["treeDropRoot"],
      )}
      onDragLeave={onDropItem && dragLeave}
      onDragOver={onDropItem && ((event) => dragOver(event, { id: undefined }))}
      onDrop={onDropItem && ((event) => drop(event, undefined))}
      role="tree"
    >
      {rows}
    </ul>
  );
}
