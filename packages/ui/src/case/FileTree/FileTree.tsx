import { clsx } from "clsx";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { ActionMenu, type ActionMenuItem } from "../../base/ActionMenu/ActionMenu";
import { Button } from "../../base/Button/Button";
import { Dialog } from "../../base/Dialog/Dialog";
import { FileIcon } from "../../base/FileIcon/FileIcon";
import { IconButton } from "../../base/IconButton/IconButton";
import { type TreeEditor, type TreeNode, TreeView } from "../../base/TreeView/TreeView";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";

/**
 * 作成と名前の変更の結果。呼ぶ側は、受け入れたときは、作った項目か名前を変えた項目の id を返す。
 * 呼ぶ側の規則で名前を断るときは、理由の文を返す。FileTree は欄を開いたまま、欄の下に理由を出す。
 * 保存を待つときも、id は先に返す。FileTree は、利用者が木を操作するか、フォーカスがほかへ移るまでの間に、その項目が木に出たら、フォーカスをその項目へ移す。保存の失敗は、呼ぶ側が出す。
 */
export type FileTreeResult = { id: string } | { error: string };

/** 呼ぶ側が非同期に決めるときは、Promise で返す。FileTree は、決まるまで欄を開いたまま、確定を重ねて受けない。 */
export type FileTreeOutcome = FileTreeResult | Promise<FileTreeResult>;

export type FileTreeProps = {
  title?: string;
  /** ファイルとディレクトリの木。children を持つ項目がディレクトリである。項目の名前は label で描き、content を使わない。 */
  items: readonly TreeNode[];
  selectedId?: string;
  onSelect: (id: string) => void;
  defaultExpandedIds?: readonly string[];
  /** 渡すと、新しいファイルのボタンを出す。parentId は、選んだディレクトリか、選んだファイルのディレクトリである。 */
  onCreate?: (name: string, parentId: string | undefined) => FileTreeOutcome;
  /** 渡すと、新しいディレクトリのボタンを出す。parentId は onCreate と同じ決め方である。 */
  onCreateDirectory?: (name: string, parentId: string | undefined) => FileTreeOutcome;
  /** 渡すと、選んだ項目の操作のメニューに、名前の変更を足す。名前を変えずに確定したときは呼ばない。 */
  onRename?: (id: string, name: string) => FileTreeOutcome;
  /**
   * 渡すと、選んだ項目の操作のメニューに「移動」を足し、マウスのドラッグ＆ドロップでも移せるようにする。parentId は移す先のディレクトリで、根は undefined である。
   * FileTree は、いまの親へ移すときは呼ばず、ディレクトリを自分の中へ移すときと、移す先に同じ名前の項目があるときは、呼ばずに理由を出す。
   * 受け入れたときは、移した項目の新しい id を返す。FileTree は、その項目が木に出たら、移す先を開いてフォーカスを移す。
   */
  onMove?: (id: string, parentId: string | undefined) => FileTreeOutcome;
  /**
   * 渡すと、false を返すディレクトリとその下を、移す先にしない。移す先を選ぶダイアログの木に出さず、ドラッグ＆ドロップでは落とす先にしない。
   * 呼ぶ側が中身を一覧に出さないディレクトリ（node_modules）に使う。
   */
  canMoveInto?: (directoryId: string) => boolean;
  /** 渡すと、選んだ項目の操作のメニューに、削除を足し、木の項目の Delete のキーでも呼ぶ。確認は呼ぶ側が行う。 */
  onDelete?: (id: string) => void;
  /** 渡すと、木の代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }>;
  /** true のときは、面を地の色で塗り、隣のエディタと塗りで分ける。PC の配置で、画面の左に並べるときに使う。 */
  sidebar?: boolean;
  /** 移す先を選ぶダイアログと、そのボタンに付ける `data-testid`。 */
  testIds?: { moveDialog: string; moveConfirm: string; moveCancel: string };
};

type Editing =
  | { kind: "file"; parentId: string | undefined }
  | { kind: "directory"; parentId: string | undefined }
  | { kind: "rename"; id: string };

const FIELD_LABEL: Record<Editing["kind"], string> = {
  file: "新しいファイルの名前",
  directory: "新しいディレクトリの名前",
  rename: "新しい名前",
};

/** 呼ぶ側の Promise が失敗したときに、欄の下に出す理由。 */
const REJECTED_MESSAGE = "名前を確認できませんでした。もう一度試してください。";

/** 呼ぶ側の移す操作の Promise が失敗したときの理由。 */
const MOVE_REJECTED_MESSAGE = "移せませんでした。もう一度試してください。";

type Found = { node: TreeNode; parent: TreeNode | undefined };

const find = (nodes: readonly TreeNode[], id: string, parent?: TreeNode): Found | undefined => {
  for (const node of nodes) {
    if (node.id === id) return { node, parent };
    const found = node.children && find(node.children, id, node);
    if (found) return found;
  }
  return undefined;
};

const withIcons = (nodes: readonly TreeNode[]): TreeNode[] =>
  nodes.map((node) => ({
    ...node,
    icon:
      node.icon ??
      ((isOpen) => (
        <FileIcon isOpen={isOpen} kind={node.children ? "directory" : "file"} name={node.label} />
      )),
    children: node.children && withIcons(node.children),
  }));

/** 名前の誤りの理由。誤りが無ければ undefined を返す。siblings は、同じディレクトリのほかの項目の名前である。 */
const problemOf = (name: string, siblings: readonly string[]): string | undefined => {
  if (name === "") return "名前を入れてください。";
  if (name.includes("/")) return "名前に / は使えません。";
  if (name === "." || name === "..") return ". と .. は名前に使えません。";
  if (siblings.includes(name)) return `${name} は、この場所に既にあります。`;
  return undefined;
};

/** 移す先を選ぶダイアログの木で、根を表す項目の id。項目のパスと重ならない。 */
const ROOT_ID = "\0root";

/** ダイアログの木の根の行。閉じないよう、子を持たせず、ディレクトリと同じ段に置く。 */
const ROOT_NODE: TreeNode = {
  id: ROOT_ID,
  label: "プロジェクトのルート",
  icon: (isOpen) => <FileIcon isOpen={isOpen} kind="directory" name="" />,
};

const isWithin = (id: string, base: string) => id === base || id.startsWith(`${base}/`);

const directoriesOf = (
  nodes: readonly TreeNode[],
  canMoveInto: (id: string) => boolean,
): TreeNode[] =>
  nodes
    .filter((node) => node.children !== undefined && canMoveInto(node.id))
    .map((node) => ({
      id: node.id,
      label: node.label,
      children: directoriesOf(node.children ?? [], canMoveInto),
    }));

/**
 * 項目を移す先の誤りの理由。いまの親へ移すときと、移す項目か移す先のディレクトリが木に無いとき（その間に消えたとき）は、何もしないので null を返す。誤りが無ければ undefined を返す。
 * ディレクトリの id は、作業ディレクトリからのパスで、子の id は親の id で始まる。
 */
const moveProblemOf = (
  items: readonly TreeNode[],
  id: string,
  parentId: string | undefined,
): string | null | undefined => {
  const found = find(items, id);
  // ディレクトリを自分の行へ落としたときは、少し動かしただけの誤ったドラッグとみなす
  if (!found || found.parent?.id === parentId || parentId === id) return null;
  if (parentId !== undefined && isWithin(parentId, id))
    return "ディレクトリを、自分の中へは移せません。";
  const target = parentId === undefined ? undefined : find(items, parentId)?.node;
  if (parentId !== undefined && target?.children === undefined) return null;
  const siblings = target?.children ?? items;
  if (siblings.some((node) => node.label === found.node.label)) {
    const path = parentId === undefined ? found.node.label : `${parentId}/${found.node.label}`;
    return `${path} は既にあります。別の名前にしてください。`;
  }
  return undefined;
};

type MoveDialogProps = {
  item: TreeNode;
  items: readonly TreeNode[];
  initialParentId: string | undefined;
  canMoveInto: (directoryId: string) => boolean;
  /** 選んだ先へ移す。断られたときは理由の文を返す。 */
  onMove: (parentId: string | undefined) => string | undefined | Promise<string | undefined>;
  onClose: () => void;
  testIds: FileTreeProps["testIds"];
};

/**
 * 移す先のディレクトリを選ぶダイアログ。ディレクトリだけの木の先頭に、根の行を置く。初めは、項目のいまの親を選ぶ。
 * 「移動する」を押すと移し、断られたときは、木の下に理由を出してダイアログを開いたままにする。
 */
function MoveDialog({
  item,
  items,
  initialParentId,
  canMoveInto,
  onMove,
  onClose,
  testIds,
}: MoveDialogProps) {
  const [target, setTarget] = useState(initialParentId ?? ROOT_ID);
  // 選んだディレクトリが、開いている間に木から消えたら、根を選び直す
  if (target !== ROOT_ID && find(items, target)?.node.children === undefined) setTarget(ROOT_ID);
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const errorId = useId();
  const tree: TreeNode[] = [ROOT_NODE, ...directoriesOf(items, canMoveInto)];

  const confirm = () => {
    if (isBusy) return;
    const outcome = onMove(target === ROOT_ID ? undefined : target);
    if (!(outcome instanceof Promise)) return setError(outcome);
    setBusy(true);
    void outcome
      .catch(() => MOVE_REJECTED_MESSAGE)
      .then((problem) => {
        setBusy(false);
        setError(problem);
      });
  };

  return (
    <Dialog
      footer={
        <>
          <Button
            data-testid={testIds?.moveCancel}
            disabled={isBusy}
            onClick={onClose}
            variant="secondary"
          >
            やめる
          </Button>
          <Button data-testid={testIds?.moveConfirm} isLoading={isBusy} onClick={confirm}>
            移動する
          </Button>
        </>
      }
      isOpen
      onClose={() => !isBusy && onClose()}
      testId={testIds?.moveDialog}
      title={`${item.label} を移す`}
    >
      <div
        aria-describedby={error === undefined ? undefined : errorId}
        className="flex flex-col gap-2"
      >
        <div className="max-h-72 overflow-y-auto rounded-control border border-border-field py-1">
          <TreeView
            defaultExpandedIds={ancestorIds(initialParentId)}
            density="compact"
            items={withIcons(tree)}
            label="移す先"
            onSelect={(id) => {
              setTarget(id);
              setError(undefined);
            }}
            selectedId={target}
            textSize="body-compact"
          />
        </div>
        {error !== undefined && (
          <span className="text-compact text-danger" id={errorId} role="alert">
            {error}
          </span>
        )}
      </div>
    </Dialog>
  );
}

/** ディレクトリの id と、その祖先の id。 */
const ancestorIds = (id: string | undefined): string[] => {
  if (id === undefined) return [];
  const parts = id.split("/");
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
};

type NameFieldProps = {
  label: string;
  initialValue: string;
  /** 開いたときに選ぶ範囲の終わり。始まりは 0 である。 */
  selectionEnd: number;
  siblings: readonly string[];
  /** 確定した名前を渡す。呼ぶ側が名前を断ったときは、理由の文を返す。 */
  onCommit: (name: string) => string | undefined | Promise<string | undefined>;
  onCancel: () => void;
};

/**
 * 木の行の中の名前の欄。開くとフォーカスを移し、selectionEnd までを選ぶ。
 * Enter のキーで確定し、名前に誤りがあるか、呼ぶ側が名前を断ったときは、欄を開いたまま、欄の下に理由を出す。Esc のキーでやめる。
 * 欄からフォーカスが外れたときは、誤りの無い名前なら確定し、空か誤りがあるか、呼ぶ側が断ったときはやめる。ほかのウィンドウへ移って外れたときは、確定もやめるもしない。
 * 名前を変えずに確定したときは、やめたときと同じにする。
 */
function NameField({
  label,
  initialValue,
  selectionEnd,
  siblings,
  onCommit,
  onCancel,
}: NameFieldProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter か Esc で終えた後に、欄が外れて blur が届いても、2 度目の確定ややめるを呼ばない
  const isDone = useRef(false);
  const isBusyRef = useRef(false);
  const blurredWhileBusy = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const errorId = useId();

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(0, selectionEnd);
  }, [selectionEnd]);

  const cancel = () => {
    // 呼ぶ側が決める前にやめると、決まった後の操作だけが実行される。決まるまでは、やめるを受けない
    if (isDone.current || isBusyRef.current) return;
    isDone.current = true;
    onCancel();
  };

  const finish = (problem: string | undefined, isBlur: boolean) => {
    if (problem === undefined) {
      isDone.current = true;
      return;
    }
    if (isBlur) return cancel();
    setError(problem);
  };

  const submit = (isBlur: boolean) => {
    if (isDone.current || isBusyRef.current) return;
    const name = value.trim();
    if (name !== "" && name === initialValue) return cancel();
    const invalid = problemOf(name, siblings);
    if (invalid !== undefined) return finish(invalid, isBlur);
    const outcome = onCommit(name);
    if (!(outcome instanceof Promise)) return finish(outcome, isBlur);
    // 呼ぶ側が決めるまで、確定を重ねて受けない。待つ間にフォーカスが外れたときは、断られたらやめる
    isBusyRef.current = true;
    blurredWhileBusy.current = false;
    setBusy(true);
    void outcome
      .catch(() => REJECTED_MESSAGE)
      .then((problem) => {
        isBusyRef.current = false;
        setBusy(false);
        finish(problem, isBlur || blurredWhileBusy.current);
      });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // IME の変換を確定する Enter では、名前を確定しない。Safari は変換を確定する Enter を、isComposing を外し keyCode を 229 にして送る
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      submit(false);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  };

  return (
    // 欄の枠と余白の分だけ左へ寄せ、欄の中の名前を、ふだんの行の名前と同じ位置に描く
    <span className="-ml-1 flex flex-col">
      <input
        aria-busy={isBusy || undefined}
        aria-describedby={error === undefined ? undefined : errorId}
        aria-invalid={error === undefined ? undefined : true}
        aria-label={label}
        autoComplete="off"
        className={clsx(
          // 欄の行には輪を引かないので、欄が自分の輪を持つ。輪は枠に重ねて内側に引き、枠と二重にしない
          "h-5 w-full min-w-0 rounded-control border bg-surface px-1 text-body-compact text-text focus-visible:focus-ring-inset",
          // 触る端末では、行の上下の余白に欄を広げ、行の高さを 44px のまま欄を 44px で押せるようにする（apps/playground/adr/0009-dense-text-and-targets.md）
          "pointer-coarse:-my-3 pointer-coarse:h-11",
          error === undefined ? "border-border-field" : "border-danger",
        )}
        onBlur={() => {
          // ほかのウィンドウへ移ったときは、戻ると欄にフォーカスが戻るので、確定もやめるもしない
          if (!document.hasFocus()) return;
          if (isBusyRef.current) blurredWhileBusy.current = true;
          else submit(true);
        }}
        onChange={(event) => {
          setValue(event.target.value);
          if (error !== undefined) setError(problemOf(event.target.value.trim(), siblings));
        }}
        onKeyDown={handleKeyDown}
        ref={inputRef}
        spellCheck={false}
        value={value}
      />
      {error !== undefined && (
        <span className="flex items-center gap-1 pt-2 text-compact text-danger" id={errorId}>
          <svg aria-hidden="true" className="shrink-0" height="16" viewBox="0 0 16 16" width="16">
            <circle cx="8" cy="8" fill="none" r="7" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 4v5M8 11v1" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          {error}
        </span>
      )}
    </span>
  );
}

/**
 * ファイルとディレクトリの一覧と、ファイルとディレクトリの作成、名前の変更、削除の操作。TreeView と ActionMenu を組む。
 * 作成は、題の右のボタンから、選んだディレクトリ（ファイルを選んでいるときは、そのファイルのディレクトリ）の子の先頭に、名前の欄の行を足して行う。
 * 名前の変更は、木の項目の F2 のキーか、選んだ項目の操作のメニューから、その行の名前を欄に替えて行う。ファイルは拡張子の前までを選んで始める。
 * 名前の欄の確定、やめる、誤りの表示は NameField のとおりで、欄を外した後は、フォーカスを木の項目へ戻す。
 * Delete のキーを押すと、その項目で onDelete を呼ぶ（onDelete を渡したとき）。確認のダイアログは呼ぶ側が開く。
 */
export function FileTree({
  title = "ファイル",
  items,
  selectedId,
  onSelect,
  defaultExpandedIds,
  onCreate,
  onCreateDirectory,
  onRename,
  onMove,
  canMoveInto = () => true,
  onDelete,
  state,
  sidebar = false,
  testIds,
}: FileTreeProps) {
  // 欄を閉じる更新と、フォーカスを移す項目を渡す更新を、1 つの state でそろえる
  const [{ editing, focusAfterEdit }, setEdit] = useState<{
    editing?: Editing;
    focusAfterEdit?: string;
  }>({});
  // 空の木で作成を確定した後、最初の項目が木に出るまでの間。木を外さずに描き、出た項目へフォーカスを移せるようにする
  const [isAwaitingFirst, setAwaitingFirst] = useState(false);
  if (isAwaitingFirst && items.length > 0) setAwaitingFirst(false);
  const createButtons = useRef(new Map<"file" | "directory", HTMLButtonElement>());
  const editingTargetId = editing?.kind === "rename" ? editing.id : editing?.parentId;
  const editingTarget = editingTargetId === undefined ? undefined : find(items, editingTargetId);
  // 欄を開いている間に、名前を変える項目か作る場所が木から消えたら、欄を閉じる
  if (editingTargetId !== undefined && editingTarget === undefined) setEdit({});
  const selected = selectedId === undefined ? undefined : find(items, selectedId);

  // 呼ぶ側が決めるまでは、別の欄を開かない。決まった後の更新が、後から開いた欄を閉じるのを防ぐ
  const [isDeciding, setDeciding] = useState(false);
  const startRename = (id: string) => !isDeciding && setEdit({ editing: { kind: "rename", id } });
  const startCreate = (kind: "file" | "directory") => {
    if (isDeciding) return;
    const parent = selected?.node.children ? selected.node : selected?.parent;
    setAwaitingFirst(false);
    setEdit({ editing: { kind, parentId: parent?.id } });
  };

  const menuItems: ActionMenuItem[] = [];
  if (selected && onRename) {
    menuItems.push({
      id: "rename",
      label: "名前を変える",
      onSelect: () => startRename(selected.node.id),
    });
  }
  /** 移す先にできるか。canMoveInto が false を返すディレクトリの下も、移す先にしない。根は常に移す先にできる。 */
  const isMoveTarget = (parentId: string | undefined) =>
    parentId === undefined || ancestorIds(parentId).every((id) => canMoveInto(id));
  const [moving, setMoving] = useState<string>();
  const [moveError, setMoveError] = useState<string>();
  const [revealId, setRevealId] = useState<string>();
  const movingItem = moving === undefined ? undefined : find(items, moving);
  // ダイアログを開いている間に、移す項目が木から消えたら、ダイアログを閉じる
  if (moving !== undefined && movingItem === undefined) setMoving(undefined);

  /** 項目を移す。いまの親へ移すときは何もしない。断ったときは理由の文を返す。 */
  const move = (
    id: string,
    parentId: string | undefined,
  ): string | undefined | Promise<string | undefined> => {
    if (!isMoveTarget(parentId)) return undefined;
    const problem = moveProblemOf(items, id, parentId);
    if (problem === null) return undefined;
    if (problem !== undefined) return problem;
    const settleMove = (result: FileTreeResult | undefined) => {
      if (result !== undefined && "error" in result) return result.error;
      if (result !== undefined) setRevealId(result.id);
      return undefined;
    };
    const outcome = onMove?.(id, parentId);
    return outcome instanceof Promise ? outcome.then(settleMove) : settleMove(outcome);
  };

  // 呼ぶ側が決めるまで、次のドロップを受けない。古い木で判定しないためである
  const dropping = useRef(false);
  const drop = (id: string, parentId: string | undefined) => {
    if (dropping.current) return;
    setMoveError(undefined);
    const problem = move(id, parentId);
    if (!(problem instanceof Promise)) return setMoveError(problem);
    dropping.current = true;
    void problem
      .catch(() => MOVE_REJECTED_MESSAGE)
      .then((message) => {
        dropping.current = false;
        setMoveError(message);
      });
  };

  if (selected && onMove) {
    menuItems.push({
      id: "move",
      label: "移動",
      onSelect: () => {
        setMoveError(undefined);
        setMoving(selected.node.id);
      },
    });
  }
  if (selected && onDelete) {
    menuItems.push({
      id: "delete",
      label: "削除",
      isDanger: true,
      onSelect: () => onDelete(selected.node.id),
    });
  }

  const settle = (result: FileTreeResult | undefined): string | undefined => {
    if (result !== undefined && "error" in result) return result.error;
    setEdit({ focusAfterEdit: result?.id });
    if (items.length === 0 && result !== undefined) setAwaitingFirst(true);
    return undefined;
  };

  const commit = (name: string): string | undefined | Promise<string | undefined> => {
    const outcome =
      editing?.kind === "file"
        ? onCreate?.(name, editing.parentId)
        : editing?.kind === "directory"
          ? onCreateDirectory?.(name, editing.parentId)
          : editing?.kind === "rename"
            ? onRename?.(editing.id, name)
            : undefined;
    if (!(outcome instanceof Promise)) return settle(outcome);
    setDeciding(true);
    return outcome.then(settle).finally(() => {
      setDeciding(false);
    });
  };

  const cancel = () => {
    const kind = editing?.kind;
    setEdit({});
    // 空の木で作成をやめると木が外れ、フォーカスの戻り先が無くなるので、作成を始めたボタンへ戻す
    if (items.length > 0 || kind === undefined || kind === "rename") return;
    window.setTimeout(() => {
      const active = document.activeElement;
      if (active === null || active === document.body) createButtons.current.get(kind)?.focus();
    }, 0);
  };

  const editor = ((): TreeEditor | undefined => {
    if (editing === undefined) return undefined;
    const isRename = editing.kind === "rename";
    if (editingTargetId !== undefined && editingTarget === undefined) return undefined;
    const renamed = isRename ? editingTarget?.node : undefined;
    const siblingParent = isRename ? editingTarget?.parent : editingTarget?.node;
    const siblingNodes = siblingParent === undefined ? items : (siblingParent.children ?? []);
    const initialValue = renamed?.label ?? "";
    const extension = initialValue.lastIndexOf(".");
    const content = (
      <NameField
        initialValue={initialValue}
        // 名前を変える項目と、新しく作る種類が変わったら、欄を作り直して値と誤りを消す
        key={isRename ? `rename:${editing.id}` : `${editing.kind}:${editing.parentId ?? ""}`}
        label={FIELD_LABEL[editing.kind]}
        onCancel={cancel}
        onCommit={commit}
        selectionEnd={
          renamed && !renamed.children && extension > 0 ? extension : initialValue.length
        }
        siblings={siblingNodes.filter((node) => node !== renamed).map((node) => node.label)}
      />
    );
    if (isRename) return { kind: "rename", id: editing.id, content };
    const isBranch = editing.kind === "directory";
    return {
      kind: "insert",
      parentId: editing.parentId,
      isBranch,
      icon: <FileIcon kind={isBranch ? "directory" : "file"} name="" />,
      content,
    };
  })();

  // 空の木でも、最初の項目を作る欄を出すために、作っている間と、作った項目を待つ間は木を描く
  const paneState: ToolPaneState =
    state ??
    (items.length === 0 && editing === undefined && !isAwaitingFirst
      ? { kind: "empty", message: "ファイルがありません。" }
      : { kind: "ready" });

  return (
    <ToolPane
      actions={
        <>
          {onCreate !== undefined && (
            <IconButton
              icon={
                <svg aria-hidden="true" height="16" viewBox="0 0 20 20" width="16">
                  <path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              }
              density="compact"
              label="新しいファイル"
              onClick={() => startCreate("file")}
              ref={(element) => {
                if (element) createButtons.current.set("file", element);
                else createButtons.current.delete("file");
              }}
            />
          )}
          {onCreateDirectory !== undefined && (
            <IconButton
              icon={
                <svg aria-hidden="true" height="16" viewBox="0 0 20 20" width="16">
                  <path
                    d="M2.5 5.5h5l1.5 2h8.5v8h-15zM10 9.5v4M8 11.5h4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              }
              density="compact"
              label="新しいディレクトリ"
              onClick={() => startCreate("directory")}
              ref={(element) => {
                if (element) createButtons.current.set("directory", element);
                else createButtons.current.delete("directory");
              }}
            />
          )}
          {menuItems.length > 0 && selected && (
            <ActionMenu
              density="compact"
              items={menuItems}
              label={`${selected.node.label} の操作`}
            />
          )}
        </>
      }
      state={paneState}
      surface={sidebar ? "sidebar" : "plain"}
      title={title}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto py-1">
        <TreeView
          defaultExpandedIds={defaultExpandedIds}
          density="compact"
          editor={editor}
          focusAfterEdit={focusAfterEdit}
          items={withIcons(items)}
          label={title}
          onRequestDelete={onDelete}
          canDropOn={isMoveTarget}
          onDropItem={onMove && drop}
          onRequestRename={onRename ? startRename : undefined}
          onSelect={onSelect}
          onRevealed={() => setRevealId(undefined)}
          revealId={revealId}
          selectedId={selectedId}
          textSize="body-compact"
        />
      </div>
      {moveError !== undefined && (
        <p className="border-t border-border px-2 py-1 text-compact text-danger" role="alert">
          {moveError}
        </p>
      )}
      {movingItem && (
        <MoveDialog
          initialParentId={movingItem.parent?.id}
          item={movingItem.node}
          items={items}
          canMoveInto={canMoveInto}
          onClose={() => setMoving(undefined)}
          testIds={testIds}
          onMove={(parentId) => {
            const outcome = move(movingItem.node.id, parentId);
            const close = (problem: string | undefined) => {
              if (problem === undefined) setMoving(undefined);
              return problem;
            };
            return outcome instanceof Promise ? outcome.then(close) : close(outcome);
          }}
        />
      )}
    </ToolPane>
  );
}
